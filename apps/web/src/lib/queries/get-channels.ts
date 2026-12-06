import { getApi } from '../api/api';

export const getChannels = () => getApi().channel.get();

export type Channel = NonNullable<
  Awaited<ReturnType<typeof getChannels>>['data']
>[number];
