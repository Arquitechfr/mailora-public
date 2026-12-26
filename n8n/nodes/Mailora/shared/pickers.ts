import type { Vaults } from '@mailora/sdk/vaults';
import type { ILoadOptionsFunctions, INodePropertyOptions } from 'n8n-workflow';
import { mailoraFor, vaultsFor } from './api';
import { toNodeError } from './errors';

type Loader = (this: ILoadOptionsFunctions) => Promise<INodePropertyOptions[]>;

const option = (name: string, value: string): INodePropertyOptions => ({ name, value });

/** Lists offered while a node is being filled. */
const loader = (read: (functions: ILoadOptionsFunctions) => Promise<INodePropertyOptions[]>): Loader =>
  async function (this: ILoadOptionsFunctions) {
    try {
      return await read(this);
    } catch (error) {
      throw toNodeError(this.getNode(), error);
    }
  };

const vaultLoader = (app: 'pass' | 'drive') =>
  loader(async (functions) => {
    const vaults: Vaults = await vaultsFor(functions);
    const found = vaults.list().filter((vault) => vault.app === app);
    vaults.close();
    const choices = found.map(({ id, name }) => option(name, id));
    // An empty field opens the only vault of the key: n8n shows an error on a value missing from the list.
    return found.length === 1 ? [option(`Automatic (${found[0]!.name})`, ''), ...choices] : choices;
  });

const calendarLoader = (own: boolean) =>
  loader(async (functions) => {
    const { data } = await (await mailoraFor(functions)).calendars.list();
    const choices = data.filter(({ readOnly, shared }) => !own || (!readOnly && !shared)).map(({ id, name }) => option(name, id));
    // Only a filter reads every calendar: left empty, it keeps them all.
    return own ? choices : [option('Every Calendar', ''), ...choices];
  });

export const loadOptions: Record<string, Loader> = {
  getMailboxes: loader(async (functions) => {
    const { data } = await (await mailoraFor(functions)).accounts.list();
    return data.map(({ id, email }) => option(email, id));
  }),
  getFolders: loader(async (functions) => {
    const accountId = functions.getCurrentNodeParameter('accountId');
    if (typeof accountId !== 'string' || !accountId) return [option('INBOX', 'INBOX')];
    const { data } = await (await mailoraFor(functions)).folders.list({ accountId });
    return data.map(({ path }) => option(path, path));
  }),
  getTags: loader(async (functions) => {
    const { data } = await (await mailoraFor(functions)).tags.list();
    return data.map(({ name }) => option(name, name));
  }),
  getTaskLists: loader(async (functions) => {
    const { data } = await (await mailoraFor(functions)).taskLists.list();
    return data.map(({ id, name }) => option(name, id));
  }),
  getBookingPages: loader(async (functions) => {
    const { data } = await (await mailoraFor(functions)).bookingPages.list();
    return data.map(({ id, title }) => option(title, id));
  }),
  getCalendars: calendarLoader(false),
  getOwnCalendars: calendarLoader(true),
  getPassVaults: vaultLoader('pass'),
  getDriveSpaces: vaultLoader('drive'),
};
