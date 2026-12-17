import type {
	IAuthenticateGeneric,
	Icon,
	ICredentialTestRequest,
	ICredentialType,
	INodeProperties,
} from 'n8n-workflow';

export class CevanosApi implements ICredentialType {
	name = 'cevanosApi';

	displayName = 'Cevanos API';

	icon: Icon = { light: 'file:../icons/cevanos.svg', dark: 'file:../icons/cevanos.dark.svg' };

	documentationUrl =
		'https://github.com/Cevanos-by-Cogninest/n8n-nodes-cevanos?tab=readme-ov-file#credentials';

	properties: INodeProperties[] = [
		{
			displayName: 'API Key',
			name: 'apiKey',
			type: 'string',
			typeOptions: { password: true },
			required: true,
			default: '',
			placeholder: 'cvn_sk_...',
			description:
				'Create a key in Cevanos under Settings > API keys. Give it the permissions this workflow uses: chat (send messages, rate answers), conversations:read (read conversations) and webhooks:manage (the Cevanos Trigger).',
		},
		{
			displayName: 'Base URL',
			name: 'baseUrl',
			type: 'string',
			required: true,
			default: 'https://api.cevanos.ai',
			description: 'The Cevanos API address. Change it only if Cevanos gave you a different one.',
		},
	];

	authenticate: IAuthenticateGeneric = {
		type: 'generic',
		properties: {
			headers: {
				Authorization: '=Bearer {{$credentials.apiKey}}',
			},
		},
	};

	test: ICredentialTestRequest = {
		request: {
			baseURL: '={{$credentials.baseUrl.replace(new RegExp("/+$"), "")}}',
			url: '/v1/me',
		},
	};
}
