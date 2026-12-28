import { setTimeout as delay } from 'node:timers/promises'
import {
	InstanceBase,
	InstanceStatus,
	TCPHelper,
	UDPHelper,
	type SomeCompanionConfigField,
} from '@companion-module/base'
import { UpdateActions, type ActionsSchema } from './actions.js'
import { GetConfigFields, type ModuleConfig } from './config.js'
import { UpdateFeedbacks, type FeedbacksSchema } from './feedbacks.js'
import { buildReadCommand, buildWriteCommand, parseResponse, stateKey } from './protocol.js'
import { UpdatePresets } from './presets.js'
import { UpgradeScripts } from './upgrades.js'
import { UpdateVariableDefinitions, UpdateVariableValues, type VariablesSchema } from './variables.js'

export type ModuleSchema = {
	config: ModuleConfig
	secrets: undefined
	actions: ActionsSchema
	feedbacks: FeedbacksSchema
	variables: VariablesSchema
}

export { UpgradeScripts }

const INPUT_INDEXES = [0, 1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 13]
const MAX_RESPONSE_LENGTH = 4096
const MAX_STATE_ENTRIES = 2048
const MONITORED_LAYERS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]

export default class ModuleInstance extends InstanceBase<ModuleSchema> {
	config!: Required<ModuleConfig>
	state = new Map<string, number | string>()
	lastResponse = ''
	lastError = ''

	private tcp?: TCPHelper
	private udp?: UDPHelper
	private udpResponding = false
	private receiveBuffer: string | undefined = ''
	private session?: AbortController
	private initialPollTimer?: NodeJS.Timeout
	private copyInProgress?: AbortSignal
	private pollTimer?: NodeJS.Timeout
	private pollPromise?: Promise<void>

	async init(config: ModuleConfig): Promise<void> {
		this.config = this.normalizeConfig(config)
		this.updateActions()
		this.updateFeedbacks()
		this.updateVariableDefinitions()
		this.updatePresets()
		this.connect()
	}

	async destroy(): Promise<void> {
		this.closeConnection()
		this.log('debug', 'EKS500 module destroyed')
	}

	async configUpdated(config: ModuleConfig): Promise<void> {
		this.closeConnection()
		this.config = this.normalizeConfig(config)
		this.state.clear()
		this.lastResponse = ''
		this.lastError = ''
		UpdateVariableValues(this)
		this.checkAllFeedbacks()
		this.connect()
	}

	getConfigFields(): SomeCompanionConfigField[] {
		return GetConfigFields()
	}

	updateActions(): void {
		UpdateActions(this)
	}

	updateFeedbacks(): void {
		UpdateFeedbacks(this)
	}

	updateVariableDefinitions(): void {
		UpdateVariableDefinitions(this)
		UpdateVariableValues(this)
	}

	updatePresets(): void {
		UpdatePresets(this)
	}

	getState(code: string, indexes: number[] = []): number | string | undefined {
		return this.state.get(stateKey(code, indexes))
	}

	parseIndexes(value: string): number[] {
		if (!value.trim()) return []
		return value
			.split(',')
			.map((part) => Number(part.trim()))
			.filter((part) => Number.isFinite(part))
	}

	audioCommandIndexes(code: string, index: number): number[] {
		return ['Af', 'Al', 'AB', 'Ae'].includes(code) ? [] : [index]
	}

	async copyPreset(from: number, to: number, scope: number): Promise<void> {
		const signal = this.session?.signal
		if (!signal) {
			this.reportSendError('Preset copy', 'Transport is unavailable')
			return
		}
		if (this.copyInProgress === signal) {
			this.reportSendError('Preset copy', 'Another preset copy is in progress')
			return
		}

		this.copyInProgress = signal
		try {
			await this.sendCommands(
				[
					buildWriteCommand('Nf', from),
					buildWriteCommand('Nt', to),
					buildWriteCommand('Ns', scope),
					buildWriteCommand('Nc', 1),
				],
				signal,
			)
		} finally {
			if (this.copyInProgress === signal) delete this.copyInProgress
		}
	}

	async sendCommand(command: string): Promise<void> {
		if (!command) return
		const signal = this.session?.signal
		if (!signal) {
			this.reportSendError('Command', 'Transport is unavailable')
			return
		}
		await this.trySend(command, signal)
	}

	private reportSendError(operation: string, message: string): void {
		this.lastError = message
		this.log('warn', `${operation} failed: ${message}`)
		UpdateVariableValues(this)
	}

	private async trySend(command: string, signal: AbortSignal): Promise<boolean> {
		if (signal.aborted) return false
		try {
			if (this.udp) {
				await this.udp.sendAsync(command)
				return !signal.aborted
			}
			return (await this.tcp?.sendAsync(command)) === true && !signal.aborted
		} catch (error) {
			if (!signal.aborted) this.reportSendError('Send', error instanceof Error ? error.message : String(error))
			return false
		}
	}

	private async sendCommands(commands: string[], signal: AbortSignal): Promise<void> {
		for (const [index, command] of commands.entries()) {
			if (!(await this.trySend(command, signal))) return
			if (index === commands.length - 1) return
			try {
				await delay(12, undefined, { signal })
			} catch (error) {
				if (signal.aborted) return
				throw error
			}
		}
	}

	async pollStatus(force = false): Promise<void> {
		const signal = this.session?.signal
		if (!signal) return
		if (this.pollPromise !== undefined) {
			if (!force) return this.pollPromise
			await this.pollPromise
			if (signal.aborted) return
			if (this.pollPromise !== undefined) return this.pollPromise
		}

		const poll = this.runPoll(signal).finally(() => {
			if (this.pollPromise === poll) delete this.pollPromise
		})
		this.pollPromise = poll
		return poll
	}

	private async runPoll(signal: AbortSignal): Promise<void> {
		const commands = ['?', '*', 'CM', 'TA', 'PF', 'PZ']
		for (const preset of [0, 1]) {
			for (const layer of MONITORED_LAYERS) commands.push(buildReadCommand('IN', [preset, layer]))
		}
		for (const input of INPUT_INDEXES) {
			commands.push(buildReadCommand('sF', [input]), buildReadCommand('Sf', [input]))
		}
		for (const output of [0, 1, 2]) commands.push(buildReadCommand('OB', [output]))
		for (const output of [0, 1]) commands.push(buildReadCommand('Au', [output]))
		await this.sendCommands(commands, signal)
	}

	private normalizeConfig(config: ModuleConfig): Required<ModuleConfig> {
		const port = Number(config.port ?? 10500)
		const pollInterval = Number(config.pollInterval ?? 2000)
		return {
			host: (config.host ?? '').trim().replace(/(^|\.)0+(?=\d)/g, '$1'),
			port,
			localUdpPort: Number(config.localUdpPort ?? port),
			protocol: config.protocol === 'udp' ? 'udp' : 'tcp',
			pollInterval: Number.isFinite(pollInterval) ? Math.max(0, Math.min(60000, pollInterval)) : 2000,
		}
	}

	private connect(): void {
		if (!this.config.host) {
			this.updateStatus(InstanceStatus.BadConfig, 'Enter the Eikos IP address')
			return
		}

		const ports = this.config.protocol === 'udp' ? [this.config.port, this.config.localUdpPort] : [this.config.port]
		if (ports.some((port) => !Number.isInteger(port) || port < 1 || port > 65535)) {
			this.updateStatus(InstanceStatus.BadConfig, 'Port numbers must be whole numbers from 1 to 65535')
			return
		}

		this.updateStatus(InstanceStatus.Connecting)
		if (this.config.protocol === 'udp') this.connectUdp()
		else this.connectTcp()
	}

	private connectTcp(): void {
		this.tcp = new TCPHelper(this.config.host, this.config.port)
		this.tcp.on('status_change', (status, message) => {
			if (status !== InstanceStatus.Ok && this.session) {
				this.stopSession()
				if (message) this.lastError = message
				this.state.clear()
				this.lastResponse = ''
				UpdateVariableValues(this)
				this.checkAllFeedbacks()
			}
			this.updateStatus(status, message)
		})
		this.tcp.on('error', (error) => {
			this.lastError = error.message
			this.log('error', `TCP error: ${error.message}`)
			UpdateVariableValues(this)
		})
		this.tcp.on('data', (data) => {
			if (this.session) this.processData(data)
		})
		this.tcp.on('connect', () => {
			this.startSession()
			this.updateStatus(InstanceStatus.Ok)
		})
	}

	private connectUdp(): void {
		try {
			this.udp = new UDPHelper(this.config.host, this.config.port, { bind_port: this.config.localUdpPort })
		} catch (error) {
			const message = error instanceof Error ? error.message : String(error)
			this.lastError = message
			this.updateStatus(InstanceStatus.UnknownError, message)
			UpdateVariableValues(this)
			return
		}
		this.udp.on('error', (error) => {
			this.udpResponding = false
			this.lastError = error.message
			this.updateStatus(InstanceStatus.UnknownError, error.message)
			this.log('error', `UDP error: ${error.message}`)
			UpdateVariableValues(this)
		})
		this.udp.on('data', (data, peer) => {
			if (this.session && peer.address === this.config.host) this.processData(data, true)
		})
		this.udp.on('listening', () => {
			this.updateStatus(InstanceStatus.Connecting, 'Waiting for an Eikos reply')
			this.startSession()
		})
	}

	private processData(data: Buffer, datagram = false): void {
		const lines = data.toString('ascii').split('\n')
		if (datagram) {
			lines.pop()
		} else {
			const first = lines[0] ?? ''
			lines[0] = this.receiveBuffer === undefined ? '' : this.receiveBuffer + first
			const tail = lines.pop() ?? ''
			// Discard an oversized TCP line through the next delimiter, including when split over chunks.
			if (lines.length > 0 || this.receiveBuffer !== undefined) {
				this.receiveBuffer = tail.length <= MAX_RESPONSE_LENGTH ? tail : undefined
			}
		}
		let changed = false
		for (const line of lines) {
			if (line.length > MAX_RESPONSE_LENGTH) continue
			const response = parseResponse(line)
			if (!response) continue
			this.lastResponse = response.raw
			if (response.code === 'ERROR') {
				this.lastError = `Protocol error E${response.value}`
				this.log('warn', `${this.lastError}; last response was “${response.raw}”`)
			} else {
				const key = stateKey(response.code, response.indexes)
				if (this.state.size < MAX_STATE_ENTRIES || this.state.has(key)) this.state.set(key, response.value)
			}
			changed = true
		}
		if (changed) {
			if (datagram && !this.udpResponding) {
				this.udpResponding = true
				this.updateStatus(InstanceStatus.Ok)
			}
			UpdateVariableValues(this)
			this.checkAllFeedbacks()
		}
	}

	private startSession(): void {
		this.stopSession()
		this.session = new AbortController()
		this.lastError = ''
		UpdateVariableValues(this)
		this.initialPollTimer = setTimeout(() => {
			delete this.initialPollTimer
			void this.pollStatus()
		}, 50)
		if (this.config.pollInterval > 0) {
			this.pollTimer = setInterval(() => void this.pollStatus(), Math.max(500, this.config.pollInterval))
		}
	}

	private stopSession(): void {
		this.session?.abort()
		delete this.session
		clearTimeout(this.initialPollTimer)
		clearInterval(this.pollTimer)
		delete this.initialPollTimer
		delete this.pollTimer
		delete this.pollPromise
		delete this.copyInProgress
		this.receiveBuffer = ''
		this.udpResponding = false
	}

	private closeConnection(): void {
		this.stopSession()
		this.tcp?.destroy()
		this.udp?.destroy()
		delete this.tcp
		delete this.udp
	}
}
