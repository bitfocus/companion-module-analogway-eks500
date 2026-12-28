import assert from 'node:assert/strict'
import { createSocket } from 'node:dgram'
import { once } from 'node:events'
import { createServer } from 'node:net'
import test from 'node:test'
import { setTimeout as delay } from 'node:timers/promises'
import { InstanceStatus } from '@companion-module/base'
import ModuleInstance from '../dist/main.js'

const host = '127.0.0.1'
const noop = () => {}

function createInstance(t) {
	const observed = { statuses: [], warnings: [], variables: {} }
	const instance = new ModuleInstance({
		id: 'eks500-test',
		label: 'Eikos test',
		_isInstanceContext: true,
		setActionDefinitions: noop,
		setFeedbackDefinitions: noop,
		setVariableDefinitions: noop,
		setPresetDefinitions: noop,
		checkAllFeedbacks: noop,
		setVariableValues: (values) => Object.assign(observed.variables, values),
		updateStatus: (status) => observed.statuses.push(status),
	})
	instance.log = (level, message) => {
		if (level === 'warn') observed.warnings.push(message)
	}
	t.after(() => instance.destroy())
	return { instance, ...observed }
}

async function waitFor(predicate, description) {
	const deadline = Date.now() + 5000
	while (!predicate()) {
		assert.ok(Date.now() < deadline, description)
		await delay(10)
	}
}

async function createTcpDevice(t) {
	const peers = []
	const server = createServer((socket) => {
		const peer = { socket, received: '' }
		peers.push(peer)
		socket.on('data', (data) => {
			peer.received += data.toString('ascii')
		})
	})
	server.listen(0, host)
	await once(server, 'listening')
	t.after(() => {
		for (const peer of peers) peer.socket.destroy()
		return new Promise((resolve) => server.close(resolve))
	})
	return { port: server.address().port, peers }
}

async function createUdpDevice(t) {
	const socket = createSocket('udp4')
	socket.bind(0, host)
	await once(socket, 'listening')
	t?.after(() => socket.close())
	return socket
}

test(
	'TCP stops polling during a disconnect and does a fresh poll after automatic reconnect',
	{ timeout: 10000 },
	async (t) => {
		const device = await createTcpDevice(t)
		const { instance, statuses, warnings, variables } = createInstance(t)
		await instance.init({ host, port: device.port, protocol: 'tcp', pollInterval: 500 })

		await waitFor(() => device.peers[0]?.received.endsWith('1,Au'), 'initial poll must complete')
		device.peers[0].socket.write('CM1\r\nIN1,2,4\r\n')
		await waitFor(() => variables.source_1_2 === 'Input 4', 'device response must update variables')
		device.peers[0].socket.end()
		await waitFor(() => statuses.includes(InstanceStatus.Disconnected), 'disconnect status')
		assert.equal(variables.source_1_2, 'Unknown')

		await instance.pollStatus(true)
		await delay(650)
		assert.deepEqual(warnings, [])
		await waitFor(() => device.peers[1]?.received.endsWith('1,Au'), 'reconnect must start a new poll')
		assert.equal(statuses.at(-1), InstanceStatus.Ok)
	},
)

test(
	'a config change cancels both an in-flight poll and a forced refresh waiting for it',
	{ timeout: 10000 },
	async (t) => {
		const oldDevice = await createTcpDevice(t)
		const newDevice = await createTcpDevice(t)
		const { instance, warnings } = createInstance(t)
		await instance.init({ host, port: oldDevice.port, protocol: 'tcp', pollInterval: 0 })
		await waitFor(() => oldDevice.peers[0]?.received.startsWith('?'), 'first device must have started polling')
		const refresh = instance.pollStatus(true)

		await instance.configUpdated({ host, port: newDevice.port, protocol: 'tcp', pollInterval: 0 })
		await refresh
		await waitFor(() => newDevice.peers[0]?.received.endsWith('1,Au'), 'second device must get its initial poll')

		assert.equal(oldDevice.peers[0].received.includes('1,Au'), false)
		assert.equal(newDevice.peers[0].received.match(/\?/g)?.length, 1)
		assert.equal(newDevice.peers[0].received.match(/1,Au/g)?.length, 1)
		assert.deepEqual(warnings, [])
	},
)

test('disabling during the initial delay cancels the poll timer', { timeout: 10000 }, async (t) => {
	const device = await createTcpDevice(t)
	const { instance, statuses, warnings } = createInstance(t)
	await instance.init({ host, port: device.port, protocol: 'tcp', pollInterval: 500 })

	await waitFor(() => statuses.includes(InstanceStatus.Ok), 'TCP connection must open')
	await instance.destroy()
	await delay(75)
	assert.equal(device.peers[0].received, '')
	assert.deepEqual(warnings, [])
})

test('a failed socket write stops a poll on its first command', { timeout: 10000 }, async (t) => {
	const device = await createTcpDevice(t)
	const { instance, statuses, warnings } = createInstance(t)
	await instance.init({ host, port: device.port, protocol: 'tcp', pollInterval: 0 })
	await waitFor(() => statuses.includes(InstanceStatus.Ok), 'TCP connection must open')

	const attempted = []
	instance.tcp.sendAsync = async (command) => {
		attempted.push(command)
		throw new Error('simulated write failure')
	}
	await waitFor(() => warnings.length > 0, 'initial poll must fail')
	await delay(60)
	assert.deepEqual(attempted, ['?'])
	assert.deepEqual(warnings, ['Send failed: simulated write failure'])
})

test('UDP connections share the device port and bind distinct local feedback ports', { timeout: 10000 }, async (t) => {
	const device = await createUdpDevice(t)
	const first = createInstance(t)
	const second = createInstance(t)
	const firstPort = await createUdpDevice()
	const secondPort = await createUdpDevice()
	const ports = [firstPort.address().port, secondPort.address().port]
	const closed = [once(firstPort, 'close'), once(secondPort, 'close')]
	firstPort.close()
	secondPort.close()
	await Promise.all(closed)

	const sendingPorts = new Set()
	device.on('message', (data, sender) => {
		sendingPorts.add(sender.port)
		if (data.toString() === 'CM') device.send('CM1\r\n', sender.port, sender.address)
	})
	const settings = { host, port: device.address().port, protocol: 'udp', pollInterval: 0 }
	await first.instance.init({ ...settings, localUdpPort: ports[0] })
	await second.instance.init({ ...settings, localUdpPort: ports[1] })
	await waitFor(() => first.variables.operating_mode === 'Matrix', 'first UDP connection must receive feedback')
	await waitFor(() => second.variables.operating_mode === 'Matrix', 'second UDP connection must receive feedback')
	assert.deepEqual(sendingPorts, new Set(ports))
	assert.equal(first.statuses.at(-1), InstanceStatus.Ok)
	assert.equal(second.statuses.at(-1), InstanceStatus.Ok)
})

test('handles split TCP replies and recovers after discarding an oversized reply', { timeout: 10000 }, async (t) => {
	const device = await createTcpDevice(t)
	const { instance, variables } = createInstance(t)
	await instance.init({ host, port: device.port, protocol: 'tcp', pollInterval: 0 })
	await waitFor(() => device.peers[0]?.received.startsWith('?'), 'TCP connection must be ready')

	const { socket } = device.peers[0]
	socket.write('IN1,2,')
	socket.write('12\r\n')
	await waitFor(() => variables.source_1_2 === 'SDI 2 (Input 12)', 'split response must be reassembled')
	socket.write(`CM2\r\nXX${'1'.repeat(5000)}`)
	await waitFor(() => variables.last_response === 'CM2', 'oversized tail must leave the prior reply available')
	socket.write('TA1\r\nPF4\r\n')
	await waitFor(() => variables.last_response === 'PF4', 'framing must recover on the next complete reply')
	assert.equal(variables.take_available, 0)
	assert.equal(variables.frames_valid, 4)
})

test('keeps concurrent preset copies from mixing their settings', { timeout: 10000 }, async (t) => {
	const device = await createTcpDevice(t)
	const { instance, warnings } = createInstance(t)
	await instance.init({ host, port: device.port, protocol: 'tcp', pollInterval: 0 })
	await waitFor(() => device.peers[0]?.received.endsWith('1,Au'), 'initial poll must complete')
	const peer = device.peers[0]
	peer.received = ''

	await Promise.all([instance.copyPreset(3, 1, 0), instance.copyPreset(4, 5, 1)])
	await waitFor(() => peer.received.endsWith('1Nc'), 'preset copy must finish')
	assert.equal(peer.received, '3Nf1Nt0Ns1Nc')
	assert.deepEqual(warnings, ['Preset copy failed: Another preset copy is in progress'])
})
