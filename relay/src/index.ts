import { handlePushRelayRequest, RelayEnv } from './relayCore';

export default {
  async fetch(request: Request, env: RelayEnv): Promise<Response> {
    return handlePushRelayRequest(request, env);
  },
};
