import crypto from 'crypto';
import { MadSocketClient } from 'madsocket';
import { config } from './config';
import { ObsMessage, ObsMessageData, ObsRequestData, ObsRequestResponseData, ObsRequestType, ObsTransform, SceneItem } from './obs-socket-types';

const RECONNECT_DELAY = 10000;
const REQUEST_DELAY = 1000;
const OP_VALUE = {
  HELLO: 0,
  IDENTIFY: 1,
  IDENTIFIED: 2,
  // REIDENTIFY: 3,
  // UNUSED: 4,
  EVENT: 5,
  REQUEST: 6,
  REQUEST_RESPONSE: 7,
  REQUEST_BATCH: 8,
  REQUEST_BATCH_RESPONSE: 9,
} as const;
type OpValue = typeof OP_VALUE;
const EVENT_SUB = {
  TRANSFORM: 1 << 19,
  SCENES: 1 << 2,
  SCENE_ITEMS: 1 << 7,
};

function handleHello(messageData: ObsMessage<0>) {
  const result: ObsMessage<OpValue['IDENTIFY']> = {
    op: OP_VALUE.IDENTIFY,
    d: {
      rpcVersion: 1,
      eventSubscriptions: EVENT_SUB.TRANSFORM | EVENT_SUB.SCENES | EVENT_SUB.SCENE_ITEMS,
    },
  };

  if (messageData.d.authentication) {
    const { salt, challenge } = messageData.d.authentication;
    const hashedPassword = crypto.createHash('sha256').update(config.obsPassword + salt).digest('base64');
    const secret = crypto.createHash('sha256').update(hashedPassword + challenge).digest('base64');

    result.d.authentication = secret;
  }

  return result;
}

type Status = 'idle' | 'connected' | 'active' | 'pending';
type PendingRequest = {
  timeout: ReturnType<typeof setTimeout>;
  type: string;
  reject: (reason?: any) => void;
  resolve: (value: any) => void;
};

type Listeners = {
  scene?: (name: string, items: SceneItem[]) => void;
  itemTransformed?: (transform: ObsTransform, id: number, scene: string) => void;
  itemVisibilityChange?: (value: boolean, id: number, scene: string) => void;
}

export class OBSSocket {
  socket: MadSocketClient;
  status: Status = 'idle';
  password: string;
  requestTracker = {
    currentId: 0,
    pending: {} as Record<string, PendingRequest>,
  };
  listeners: Listeners = {};

  constructor(url: string, password: string) {
    const obsSocket = this;
    this.password = password;
    this.socket = new MadSocketClient({
      connect() {
        console.log('Successfully connected to OBS');
        obsSocket.status = 'connected';
      },
      error(error) {
        console.error('Error in OBS Socket connection:', error);
      },
      disconnect() {
        console.log('OBS Disconnected');
        obsSocket.status = 'idle';
        obsSocket.connect(RECONNECT_DELAY);
      },
      message(messageBuffer) {
        try {
          const message: {
            [K in keyof ObsMessageData]: ObsMessage<K>
          }[keyof ObsMessageData] = JSON.parse(messageBuffer.toString());

          // console.log(JSON.stringify(message, null, 2));

          switch (message.op) {
            case OP_VALUE.HELLO:
              if (obsSocket.status === 'connected') {
                const response = handleHello(message);
                obsSocket.send(response, { withStatus: 'connected' });
              }
              break;
            case OP_VALUE.IDENTIFIED:
              if (obsSocket.status = 'connected') {
                obsSocket.status = 'active';
              }
              obsSocket.request('GetCurrentProgramScene', {}).then(function ({ currentProgramSceneName }) {
                obsSocket.request('GetSceneItemList', { sceneName: currentProgramSceneName }).then(function (data) {
                  obsSocket.listeners.scene?.(currentProgramSceneName, data.sceneItems);
                });
              });
              break;
            case OP_VALUE.REQUEST_RESPONSE:
              const { requestId, requestType, responseData, requestStatus } = message.d;
              const pendingRequest = obsSocket.requestTracker.pending[requestId];

              if (pendingRequest) {
                clearTimeout(pendingRequest.timeout);
                if (requestStatus.result && requestType === pendingRequest.type) {
                  pendingRequest.resolve(responseData);
                } else {
                  pendingRequest.reject(message.d);
                }
                delete obsSocket.requestTracker.pending[requestId];
              }
              break;
            case OP_VALUE.REQUEST_BATCH:
              obsSocket.send({ op: OP_VALUE.REQUEST_BATCH_RESPONSE, d: message.d });
              break;
            case OP_VALUE.EVENT:
              const { eventType, eventData } = message.d;
              switch (eventType) {
                case 'CurrentProgramSceneChanged': {
                  const { sceneName } = eventData;
                  obsSocket.request('GetSceneItemList', { sceneName }).then(function ({ sceneItems }) {
                    obsSocket.listeners.scene?.(sceneName, sceneItems);
                  });
                  break; }
                case 'SceneItemTransformChanged': {
                  const { sceneItemTransform, sceneItemId, sceneName } = eventData;
                  obsSocket.listeners.itemTransformed?.(sceneItemTransform, sceneItemId, sceneName);
                  break; }
                case 'SceneItemEnableStateChanged': {
                  const { sceneItemEnabled, sceneItemId, sceneName } = eventData;
                  obsSocket.listeners.itemVisibilityChange?.(sceneItemEnabled, sceneItemId, sceneName);
                  break; }
              }
              break;
          }
        } catch (error) {
          console.error('Failed to parse OBS Socket message:', error);
        }
      },
    }, {
      url,
      debug(/* type, data */) {
        // console.log(22222, type, data);
      }
    });
  }

  send(message: ObsMessage, { withStatus = 'active' }: { withStatus?: Status } = {}) {
    if (this.status === withStatus) {
      console.log('OBS Send', message);
      this.socket.send(JSON.stringify(message), {});
    }
  }

  connect(delay = 0) {
    const obsSocket = this;
    this.status = 'pending';

    setTimeout(function () {
      obsSocket.socket.connect()
        .catch(function () {
          obsSocket.connect(RECONNECT_DELAY);
        });
    }, delay);
  }

  request<T extends ObsRequestType>(type: T, data: ObsRequestData[T]) {
    const obsSocket = this;
    return new Promise<ObsRequestResponseData[T]>(function (resolve, reject) {
      const currentRequestId = (obsSocket.requestTracker.currentId++).toString();
      const timeout = setTimeout(function () {
        const tracker = obsSocket.requestTracker.pending[currentRequestId];
        if (tracker) {
          tracker.reject();
          clearTimeout(tracker.timeout);
          delete obsSocket.requestTracker.pending[currentRequestId];
        }
      }, REQUEST_DELAY);
      obsSocket.send({ op: OP_VALUE.REQUEST, d: {
        requestType: type,
        requestId: currentRequestId,
        requestData: data,
      } });
      const pendingRequest = { timeout, reject, type, resolve };
      obsSocket.requestTracker.pending[currentRequestId] = pendingRequest;
    });
  }

  on(listeners: Listeners) {
    Object.assign(this.listeners, listeners);
    return this;
  }
}
