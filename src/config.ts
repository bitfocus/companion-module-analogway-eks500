import { Regex, type SomeCompanionConfigField } from '@companion-module/base'

export type ModuleConfig = {
	host: string
	port: number
	localUdpPort?: number
	protocol: 'tcp' | 'udp'
	pollInterval: number
}

export function GetConfigFields(): SomeCompanionConfigField[] {
	return [
		{
			type: 'textinput',
			id: 'host',
			label: 'Eikos IP address',
			width: 6,
			default: '',
			regex: Regex.IP,
		},
		{
			type: 'number',
			id: 'port',
			label: 'Eikos device port',
			width: 3,
			min: 1,
			max: 65535,
			default: 10500,
		},
		{
			type: 'dropdown',
			id: 'protocol',
			label: 'Protocol',
			width: 3,
			default: 'tcp',
			disableAutoExpression: true,
			choices: [
				{ id: 'tcp', label: 'TCP (recommended)' },
				{ id: 'udp', label: 'UDP' },
			],
		},
		{
			type: 'number',
			id: 'pollInterval',
			label: 'Feedback polling interval (ms, 0 disables)',
			width: 6,
			min: 0,
			max: 60000,
			default: 2000,
		},
		{
			type: 'number',
			id: 'localUdpPort',
			label: 'Local UDP feedback port',
			width: 6,
			min: 1,
			max: 65535,
			default: 10500,
			isVisibleExpression: '$(options:protocol) == "udp"',
		},
		{
			type: 'static-text',
			id: 'udp_note',
			label: 'UDP feedback',
			isVisibleExpression: '$(options:protocol) == "udp"',
			width: 6,
			value:
				'Set the Eikos Remote Address to the Companion host IP and its Remote Port to the Local UDP feedback port. Use a different local port for each UDP connection on this host.',
		},
	]
}
