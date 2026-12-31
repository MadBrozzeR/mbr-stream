import type { EventSubMessageMap, MessageFragment } from './eventsub-types';
import type * as Types from '../types';

type Chatter = {
  id: string;
  name: string;
  login: string;
};

export type StreamInfo = {
  isOnline: boolean;
  viewers: number;
  chatters: Chatter[];
  userId: string;
  info: {
    title: string;
    category: string;
    language: string;
    tags: string;
  };
};

export type BadgeData = {
  url: string;
  title: string;
  description: string;
  click: { url: string; text: string; } | null;
};

export type BadgeStore = {
  [id: string]: {
    [id: string]: BadgeData;
  };
};

export type UserStore = {
  name: string;
  image: string;
  description: string;
};

export type BoundingBox = {
  left: number;
  top: number;
  width: number;
  height: number;
};

export type SceneItemVisibility = {
  visible?: boolean;
};

export type ActionResult<D> = { result: true; data: D } | { result: false; reason: string };

export type ChatCommand<T extends string = string> = {
  cmd: T;
  params: MessageFragment[];
};

export type WSEventsMap = {
  keepalive: {};
  notification: {
    event: EventSubMessageMap['notification']['payload'];
    user: UserStore | null;
    badges: BadgeData[];
    command: ChatCommand | null;
  };
  streamInfo: StreamInfo;
  interfaceAction: 'chat-clear';
  moduleSetup: { module: string; setup: Record<string, string> | null; };
  showClip: { id: string, duration: number; };
  info: string;
  transform: Record<string, BoundingBox & SceneItemVisibility>;
  visibility: Record<string, SceneItemVisibility>;
};

export type WSEvents = {
  [K in keyof WSEventsMap]: WSEvent<K>;
}[keyof WSEventsMap];

export type WSEvent<K extends keyof WSEventsMap = keyof WSEventsMap> = {
  type: K;
  payload: WSEventsMap[K];
};

export type WSIncomeEventParams = {
  'get-stream-info': {
    request: void;
    response: StreamInfo | null;
  };
  'clear-all-chats': {
    request: void;
    response: void;
  };
  'module-setup': {
    request: { view: string; module: string; setup: Record<string, string> | null; }
    response: void;
  };
  'bot-say': {
    request: string;
    response: void;
  };
  'get-categories': {
    request: { query: string; };
    response: Array<{ id: string; name: string; }>;
  },
  'update-stream-info': {
    request: { title: string; tags: string; category: string; language: string; };
    response: void;
  };
  'get-clips': {
    request: { broadcaster: string; };
    response: Types.GetClipsResponse['data'];
  };
  'show-clip': {
    request: { id: string, duration: number; };
    response: void;
  };
  'get-channel-rewards': {
    request: void;
    response: Types.GetCustomRewardResponse['data'];
  };
  'create-custom-reward': {
    request: Types.CreateCustomRewardsRequest;
    response: ActionResult<Types.CreateCustomRewardsResponse>;
  },
  'update-custom-reward': {
    request: Types.UpdateCustomRewardRequest & { id: string };
    response: ActionResult<Types.UpdateCustomRewardResponse>;
  },
  'remove-custom-reward': {
    request: { id: string };
    response: ActionResult<Types.DeleteCustomRewardResponse>;
  },
  'update-custom-reward-redemption': {
    request: { id: string; reward_id: string; status: Types.UpdateRedemptionStatusRequest['status'] };
    response: ActionResult<Types.UpdateRedemptionStatusResponse>;
  };
  'remove-message': {
    request: { id: string };
    response: ActionResult<Types.DeleteChatMessagesResponse>;
  };
};

export type WSIncomeEvent<T extends keyof WSIncomeEventParams = keyof WSIncomeEventParams> = {
  [K in T]: WSIncomeEventParams[K]['request'] extends void ? {
    action: K;
  } : {
    action: K;
    payload: WSIncomeEventParams[K]['request'];
  }
}[T];

export type WSIncomeEventActions = keyof WSIncomeEventParams;

export type WSIncomeEventRequest<T extends WSIncomeEventActions> = WSIncomeEventParams[T]['request'];
export type WSIncomeEventResponse<T extends WSIncomeEventActions> = Promise<WSIncomeEventParams[T]['response']>;
