type ObsTransformBounds = 'OBS_BOUNDS_NONE'
  | 'OBS_BOUNDS_MAX_ONLY'
  | 'OBS_BOUNDS_SCALE_TO_HEIGHT'
  | 'OBS_BOUNDS_SCALE_TO_WIDTH'
  | 'OBS_BOUNDS_SCALE_OUTER'
  | 'OBS_BOUNDS_SCALE_INNER'
  | 'OBS_BOUNDS_STRETCH';

export type ObsTransform = {
  positionX: number;
  positionY: number;
  width: number;
  height: number;
  scaleX: number;
  scaleY: number;
  sourceWidth: number;
  sourceHeight: number;
  alignment: number;
  boundsType: ObsTransformBounds;
  boundsAlignment: number;
  boundsWidth: number;
  boundsHeight: number;
  cropTop: number;
  cropBottom: number;
  cropLeft: number;
  cropRight: number;
  cropToBounds: boolean;
  rotation: number;
};

export type SceneItem = {
  inputKind: null | string;
  isGroup: boolean;
  sceneItemBlendMode: string;
  sceneItemEnabled: boolean;
  sceneItemId: number;
  sceneItemIndex: number;
  sceneItemLocked: boolean;
  sourceName: string;
  sourceType: string;
  sourceUuid: string;
  sceneItemTransform: ObsTransform;
};

export type SceneItemTransformChangedEvent = {
  eventType: 'SceneItemTransformChanged';
  eventIntent: 128; // 1 << 7 (SceneItems)
  eventData: {
    sceneName: string;
    sceneItemId: number;
    sceneItemTransform: ObsTransform;
  };
};

export type SceneTransitionStartedEvent = {
  eventType: 'SceneTransitionStarted';
  eventIntent: 16; // 1 << 4 (Transitions)
  eventData: {
    transitionName: string;
  };
};

export type SceneItemCreatedEvent = {
  eventType: 'SceneItemCreated';
  eventIntent: 128; // 1 << 7 (SceneItems)
  eventData: {
    sceneItemId: number;
    sceneItemIndex: number;
    sceneName: string;
    sceneUuid: string;
    sourceName: string;
    sourceUuid: string;
  };
};

export type CurrentProgramSceneChangedEvent = {
  eventType: 'CurrentProgramSceneChanged';
  eventIntent: 16; // 1 << 4 (Transitions)
  eventData: {
    sceneName: string;
    sceneUuid: string;
  };
};

export type SceneItemListReindexedEvent = {
  eventType: 'SceneItemListReindexed';
  eventIntent: 128; // 1 << 7 (SceneItems)
  eventData: {
    sceneItems: Array<{ sceneItemId: number; sceneItemIndex: number; }>;
    sceneName: string;
    sceneUuid: string;
  };
};

export type SceneItemRemovedEvent = {
  eventType: 'SceneItemRemoved';
  eventIntent: 128; // 1 << 7 (SceneItems)
  eventData: {
    sceneItemId: number;
    sceneName: string;
    sceneUuid: string;
    sourceName: string;
    sourceUuid: string;
  };
};

export type SceneItemEnableStateChangedEvent = {
  eventType: 'SceneItemEnableStateChanged';
  eventIntent: 128; // 1 << 7 (SceneItems)
  eventData: {
    sceneItemEnabled: boolean;
    sceneItemId: number;
    sceneName: string;
    sceneUuid: string;
  };
};

export type ObsRequestData = {
  GetSceneList: {};
  GetSceneItemList: { sceneName: string };
  GetCurrentProgramScene: {};
};

export type ObsRequestResponseData = {
  GetSceneList: {
    currentPreviewSceneName: string | null;
    currentPreviewSceneUuid: string | null;
    currentProgramSceneName: string | null;
    currentProgramSceneUuid: string | null;
    scenes: Array<{ sceneIndex: number; sceneName: string; sceneUuid: string; }>;
  };
  GetSceneItemList: {
    sceneItems: SceneItem[];
  };
  GetCurrentProgramScene: {
    currentProgramSceneName: string;
  }
};

export type ObsRequest<T extends keyof ObsRequestData = keyof ObsRequestData> = {
  requestId: string;
  requestType: T;
  requestData: ObsRequestData[T];
};

export type ObsRequestResponse<T extends keyof ObsRequestResponseData = keyof ObsRequestResponseData> = {
  requestId: string;
  requestStatus: { code: number; result: boolean; };
  requestType: T;
  responseData: ObsRequestResponseData[T];
};

export type ObsRequestType = Extract<keyof ObsRequestData, keyof ObsRequestResponseData>;

// Add more events to this union type as you expand your whiteboard tool
export type ObsEventPayload =
  | SceneItemTransformChangedEvent
  | SceneTransitionStartedEvent
  | SceneItemCreatedEvent
  | SceneItemRemovedEvent
  | SceneItemListReindexedEvent
  | SceneItemEnableStateChangedEvent
  | CurrentProgramSceneChangedEvent;

export type ObsMessageData = {
  0: {
    obsWebSocketVersion: string;
    rpcVersion: number;
    authentication?: {
      challenge: string;
      salt: string;
    };
  };
  1: {
    rpcVersion: number;
    authentication?: string; // Base64 SHA256 string if helloData.authentication exists
    eventSubscriptions?: number; // Bitmask value (e.g., 128 for SceneItems)
  };
  2: {
    negotiatedRpcVersion: number;
  };
  5: ObsEventPayload;
  6: ObsRequest,
  7: { [K in ObsRequestType]: ObsRequestResponse<K> }[ObsRequestType];
  8: {
    /**
     * Optional string identifier or timestamp sent by OBS. 
     * If present, it must be mirrored back exactly in your Pong message.
     */
    requestId?: string;
  };
  9: {
    /** Must match the exact requestId string sent in the incoming Ping message, if one was provided */
    requestId?: string;
  };
};

export type ObsMessage<C extends keyof ObsMessageData = keyof ObsMessageData> = {
  op: C;
  d: ObsMessageData[C];
};
