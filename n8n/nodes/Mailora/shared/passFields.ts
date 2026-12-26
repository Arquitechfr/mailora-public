import { isSecretField, PASS_ITEM_TYPES, type ItemInput, type PassItemType } from '@mailora/sdk/vaults';
import type { IDataObject, INodeProperties } from 'n8n-workflow';
import { Call, type Field } from './call';

export const TYPE_NAMES: Record<PassItemType, string> = {
  card: 'Card', custom: 'Custom', identity: 'Identity', login: 'Login', note: 'Note', ssh: 'SSH Key', totp: 'One-Time Code', wifi: 'Wi-Fi',
};

type Choices = Record<string, string>;
type Label = string | [label: string, hint: string] | [label: string, choices: Choices];

const FIELD_LABELS: Record<Exclude<PassItemType, 'note' | 'custom'>, Record<string, Label>> = {
  login: { password: 'Password', totp: ['One-Time Code Secret', 'Secret or otpauth:// address'], username: 'Username', urls: ['Websites', 'Separated by commas'] },
  card: { brand: 'Brand', cvv: 'CVV', expMonth: 'Expiry Month', expYear: 'Expiry Year', holder: 'Holder', number: 'Number', pin: 'PIN' },
  identity: {
    addressLine1: 'Address', addressLine2: 'Address (Line 2)', birthDate: ['Birth Date', 'YYYY-MM-DD'], city: 'City', country: 'Country', documentNumber: 'Document Number',
    documentType: ['Document Type', { driverLicense: 'Driver License', idCard: 'ID Card', other: 'Other', passport: 'Passport', residencePermit: 'Residence Permit' }],
    email: 'Email', expiresAt: ['Expires On', 'YYYY-MM-DD'], firstName: 'First Name', issuedAt: ['Issued On', 'YYYY-MM-DD'], lastName: 'Last Name', nationality: 'Nationality',
    phone: 'Phone', postalCode: 'Postal Code', region: 'Region',
  },
  totp: { account: 'Account', algorithm: ['Algorithm', { SHA1: 'SHA-1', SHA256: 'SHA-256', SHA512: 'SHA-512' }], digits: 'Digits', issuer: 'Issuer', period: 'Period (Seconds)', secret: 'Secret' },
  ssh: { fingerprint: 'Fingerprint', privateKey: 'Private Key', publicKey: 'Public Key' },
  wifi: { password: 'Password', security: ['Security', { none: 'None', wep: 'WEP', wpa2: 'WPA2', wpa3: 'WPA3' }], ssid: 'Network Name' },
};

const NUMBERS: Record<string, { initial: number; minValue: number; maxValue: number }> = {
  digits: { initial: 6, minValue: 6, maxValue: 8 },
  period: { initial: 30, minValue: 1, maxValue: 300 },
};

function fieldOf(type: PassItemType, name: string, label: Label): INodeProperties {
  const [displayName, detail] = Array.isArray(label) ? label : [label, undefined];
  if (typeof detail === 'object') {
    const options = Object.entries(detail).map(([value, choice]) => ({ name: choice, value }));
    const field: INodeProperties = { displayName, name, type: 'options', options, default: '' };
    return { ...field, default: options[0].value };
  }
  const number = NUMBERS[name];
  if (number) {
    const { initial, ...typeOptions } = number;
    return { displayName, name, type: 'number', default: initial, typeOptions };
  }
  const secret = isSecretField(type, name);
  const lines = name === 'privateKey' ? { rows: 4 } : {};
  return { displayName, name, type: 'string', default: '', ...(secret ? { typeOptions: { password: true, ...lines } } : {}), ...(detail ? { description: detail } : {}) };
}

/** What each type of item holds, then what every item has. */
export const itemFields: Field[] = [
  ...Object.entries(FIELD_LABELS).map(([type, labels]): Field => ({
    displayName: `${TYPE_NAMES[type as PassItemType]} Fields`,
    name: `${type}Fields`,
    type: 'collection',
    placeholder: 'Add Field',
    default: {},
    options: Object.entries(labels).map(([name, label]) => fieldOf(type as PassItemType, name, label)),
    for: ['create', 'update'],
    when: { itemType: [type] },
  })),
  {
    displayName: 'Additional Fields',
    name: 'itemFields',
    type: 'collection',
    placeholder: 'Add Field',
    default: {},
    options: [
      {
        displayName: 'Custom Fields',
        name: 'custom',
        type: 'fixedCollection',
        typeOptions: { multipleValues: true },
        placeholder: 'Add Custom Field',
        default: {},
        description: 'On an update, replaces all the custom fields of the item',
        options: [
          {
            displayName: 'Field',
            name: 'field',
            values: [
              { displayName: 'Label', name: 'label', type: 'string', default: '' },
              { displayName: 'Value', name: 'value', type: 'string', default: '' },
              { displayName: 'Hidden', name: 'hidden', type: 'boolean', default: false, description: 'Whether Pass hides the value like a password' },
            ],
          },
        ],
      },
      { displayName: 'New Name', name: 'name', type: 'string', default: '', description: 'To rename the item, on an update' },
      { displayName: 'Notes', name: 'notes', type: 'string', typeOptions: { rows: 3 }, default: '' },
      { displayName: 'Tags', name: 'tags', type: 'string', default: '', description: 'Separated by commas' },
    ],
    for: ['create', 'update'],
  },
];

export const itemTypeOptions = PASS_ITEM_TYPES.map((value) => ({ name: TYPE_NAMES[value], value })).sort((a, b) => a.name.localeCompare(b.name));

export function itemInput(call: Call, type: PassItemType): ItemInput<PassItemType> {
  const { custom, name, notes, tags } = call.fields('itemFields') as { custom?: { field?: { label: string; value: string; hidden: boolean }[] }; name?: string; notes?: string; tags?: string };
  const fields: IDataObject = type === 'note' || type === 'custom' ? {} : { ...call.fields(`${type}Fields`) };
  if (fields.urls !== undefined) fields.urls = Call.list(fields.urls);
  return {
    ...(name?.trim() ? { name: name.trim() } : {}),
    ...(notes === undefined ? {} : { notes }),
    ...(tags === undefined ? {} : { tags: Call.list(tags) }),
    ...(custom === undefined ? {} : { custom: custom.field ?? [] }),
    fields,
  };
}
