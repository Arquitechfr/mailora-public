import type { IAuthenticateGeneric, Icon, ICredentialTestRequest, ICredentialType, INodeProperties } from 'n8n-workflow';

export class MailoraApi implements ICredentialType {
  name = 'mailoraApi';

  displayName = 'Mailora API';

  icon: Icon = { light: 'file:../icons/mailora.svg', dark: 'file:../icons/mailora.dark.svg' };

  documentationUrl = 'https://mailora.me/developers';

  properties: INodeProperties[] = [
    {
      displayName: 'API Key',
      name: 'apiKey',
      type: 'string',
      typeOptions: { password: true },
      default: '',
      required: true,
      placeholder: 'mlr_live_…',
      description:
        'Create it in Mailora, Settings → Developers. For Pass and Drive, keep the part after the dot: it decrypts your vaults inside n8n and is never sent to Mailora.',
    },
  ];

  /** Only the first part of the key leaves n8n. The part after the dot opens the vaults. */
  authenticate: IAuthenticateGeneric = {
    type: 'generic',
    properties: { headers: { Authorization: '=Bearer {{$credentials.apiKey.trim().split(".")[0]}}' } },
  };

  test: ICredentialTestRequest = {
    request: { baseURL: 'https://api.mailora.me/v1', url: '/credentials', method: 'GET' },
  };
}
