import { IncomingMessage, OutgoingHttpHeaders } from 'http';
import https from 'https';
import http from 'http';
import { Logger } from 'mbr-logger';
import type { RequestParams, RequestUrl, RESTMethod, Notification, CommandGroup } from './types';
import { config } from './config';
import type { BadgeInfo, EventSubMessageMap, EventSubNotification, EventSubType } from './common-types/eventsub-types';
import type { ActionResult, BadgeData, BadgeStore, BoundingBox } from './common-types/ws-events';
import { ObsTransform } from './obs-socket-types';

export function jsonToUrlEncoded<D extends RequestParams> (data: D) {
  let result = '';

  for (const key in data) if (data[key] !== undefined) {
    if (data[key] instanceof Array) {
      data[key].forEach((value) => {
        if (typeof value === 'object') {
          result += `${result ? '&' : ''}${key}=${encodeURIComponent(JSON.stringify(value))}`;
        } else {
          result += `${result ? '&' : ''}${key}=${encodeURIComponent(value)}`;
        }
      });
    } else if (data[key] instanceof Object) {
      result += `${result ? '&' : ''}${key}=${encodeURIComponent(JSON.stringify(data[key]))}`;
    } else {
      result += `${result ? '&' : ''}${key}=${encodeURIComponent(data[key])}`;
    }
  }

  return result;
}

export function getResponseData (response: IncomingMessage) {
  const result: Buffer[] = [];
  let length = 0;

  return new Promise<Buffer>(function (resolve, reject) {
    response.on('data', function (chunk) {
      result.push(chunk);
      length += chunk.length;
    }).on('end', function () {
      resolve(Buffer.concat(result, length));
    }).on('error', reject);
  });
}

function getResponseJson (response: IncomingMessage) {
  return getResponseData(response).then(function (data) {
    return data.length ? JSON.parse(data.toString()) : undefined;
  });
}

function urlWithParams (url: string, params: RequestParams = {}) {
  const requestParams = jsonToUrlEncoded(params);

  return requestParams ? `${url}?${requestParams}` : url;
}

export function doRequest (
  url: RequestUrl,
  method: RESTMethod = 'GET',
  data: string = '',
  headers: OutgoingHttpHeaders = {}
) {
  return new Promise<IncomingMessage>(function (resolve, reject) {
    const requestUrl = typeof url === 'string'
      ? url
      : url.length === 2
        ? urlWithParams(url[0], url[1])
        : urlWithParams(url[0] + url[1], url[2]);
    log(`Request ${method} ${requestUrl}`);
    const isTls = requestUrl.substring(0, 5) === 'https';
    log(`Data: ${data}`);

    (isTls ? https : http)
      .request(requestUrl, {
        method,
        headers,
      })
      .on('response', async function (response) {
        log(`Request ${method} ${requestUrl} returned status ${response.statusCode}`);

        try {
          if (response.statusCode && response.statusCode < 400) {
            resolve(response);
          } else {
            const status = response.statusCode;
            const data = response;
            reject({ status, data });
          }
        } catch (error) {
          reject(error);
        }
      })
      .on('error', function (error) {
        log(`Request ${method} ${requestUrl} error with message ${error.message}`);
      })
      .end(data);
  });
}

export function apiRequest<R> (
  url: RequestUrl,
  method: RESTMethod = 'GET',
  params: RequestParams = {},
  headers: OutgoingHttpHeaders = {},
): Promise<R> {
  const data = headers['content-type'] === 'application/json' ? JSON.stringify(params) : jsonToUrlEncoded(params);
  return doRequest(url, method, data, { 'content-type': 'application/x-www-form-urlencoded', ...headers, })
    .then(function (response) {
      return getResponseJson(response);
    }).catch(async function (error) {
      const errorData = error.data;
      if (errorData instanceof IncomingMessage) {
        const data = await getResponseJson(errorData);
        log(`Error ${error.status}: ${JSON.stringify(data)}`)
        throw { status: error.status, data };
      } else {
        throw error;
      }
    });
}

export async function parseError (error: any) {
  if (error instanceof IncomingMessage) {
    const data = await getResponseData(error);

    return { status: error.statusCode, data };
  }

  return error;
}

const logger = new Logger(config.logFile, {
  listeners: {
    error: console.log,
    fallback: console.log,
  }
});

export function log(message: string, type: string = 'log') {
  logger.put(`[${new Date().toJSON()}]${type}|${message}`)
};

export const isKeyOf = <T extends {}>(key: string | number | symbol, source: T): key is keyof T => key in source;
export const isDefined = <T>(value: T | undefined): value is T => !(value === undefined);

export function getStringRecord (source?: string) {
  if (!source) {
    return null;
  }

  try {
    const data = JSON.parse(source);
    const result: Record<string, string> = {};

    for (const key in data) if (data[key] && typeof data[key] === 'string') {
      result[key] = data[key];
    }

    return result;
  } catch (error) {
    return null;
  }
}

export function isEventSubMessageType<K extends keyof EventSubMessageMap> (
  data: EventSubMessageMap[keyof EventSubMessageMap],
  type: K
): data is EventSubMessageMap[K] {
  return data.metadata.message_type === type;
};

export function isEventSubNotificationType<T extends keyof EventSubType>(
  data: EventSubNotification<any>,
  type: T
): data is EventSubNotification<T> {
  return isEventSubMessageType(data, 'notification') && isEventType(data.payload, type);
}

export function isEventType<T extends keyof EventSubType>(
  notification: Notification<any>,
  ...types: T[]
): notification is { [K in T]: Notification<K> }[T] {
  for (let index = 0 ; index < types.length ; ++index) {
    if (notification.subscription.type === types[index]) {
      return true;
    }
  }

  return false;
}

export function areMatchedObjects (object1: object, object2: object) {
  return JSON.stringify(object1) === JSON.stringify(object2);
}

export function getUserBadges (badges: BadgeInfo[], badgeStore: BadgeStore) {
  const result: BadgeData[] = [];

  badges.forEach(function (badgeInfo) {
    const data = badgeStore[badgeInfo.set_id]?.[badgeInfo.id];
    if (data) {
      result.push(data);
    }
  });

  return result;
}

export function wait (time: number) {
  return time ? new Promise(function (resolve) {
    setTimeout(resolve, time);
  }) : Promise.resolve();
}

export function consoleLogOptimized (timeout = 0, handler = console.log) {
  type Params = Parameters<typeof console.log>;
  let params: Params | null = null;
  let timeoutRef: ReturnType<typeof setTimeout> | null = null;

  return function (...args: Params) {
    params = args;
    timeoutRef && clearTimeout(timeoutRef);

    timeoutRef = setTimeout(function () {
      params && handler(...params);
      timeoutRef && clearTimeout(timeoutRef);
      timeoutRef = null;
      params = null;
    }, timeout);
  }
}

export function getGroupFromBadges (badges: BadgeInfo[]) {
  let group: CommandGroup = 'chatter';

  badges.some(function (badge) {
    switch (badge.set_id) {
      case 'broadcaster':
        group = 'broadcaster';
        return true;
      case 'moderator':
      case 'lead_moderator':
        group = 'moderator';
        return true;
      case 'artist-badge':
        group = 'artist';
        return true;
    }

    return false;
  });

  return group;
}

export function getActionResponse <R>(promise: Promise<R>): Promise<ActionResult<R>> {
  return promise
    .then(function (data) {
      return { result: true as const, data };
    })
    .catch(function (error) {
      console.log(error);
      const reason: string = (
        error instanceof Object &&
        'data' in error &&
        error.data instanceof Object &&
        'message' in error.data &&
        typeof error.data.message === 'string'
      ) ? error.data.message : '';
      return { result: false as const, reason };
    });
}

function getAnchorOffset (alignment: number, width: number, height: number) {
  let offsetX = 0;
  let offsetY = 0;

  if (alignment & 1) {
    // keep;
  } else if (alignment & 2) {
    offsetX = -width;
  } else {
    offsetX = -width / 2;
  }

  if (alignment & 4) {
    // keep;
  } else if (alignment & 8) {
    offsetY = -height;
  } else {
    offsetY = -height / 2;
  }

  return { offsetX, offsetY };
}

export function getSceneItemBox (transform: ObsTransform): BoundingBox {
  const { scaleX, scaleY } = transform;
  const baseWidth = transform.width - (transform.cropLeft + transform.cropRight) * scaleX;
  const baseHeight = transform.height - (transform.cropTop + transform.cropBottom) * scaleY;

  let left = transform.positionX;
  let top = transform.positionY;
  let width = 0;
  let height = 0;
  let boundingWidth = baseWidth;
  let boundingHeight = baseHeight;

  if (transform.boundsType === 'OBS_BOUNDS_NONE') {
    width = baseWidth;
    height = baseHeight;
  } else {
    // const boundsAnchor = getAnchorOffset(transform.boundsAlignment, transform.boundsWidth, transform.boundsHeight);
    boundingWidth = transform.boundsWidth;
    boundingHeight = transform.boundsHeight;
    // left = left + boundsAnchor.offsetX;
    // top = top + boundsAnchor.offsetY;

    switch (transform.boundsType) {
      case 'OBS_BOUNDS_STRETCH': {
        width = transform.boundsWidth;
        height = transform.boundsHeight;
        break; }
      case 'OBS_BOUNDS_SCALE_TO_WIDTH': {
        width = transform.boundsWidth;
        height = width / baseWidth * baseHeight;
        height = transform.cropToBounds ? Math.min(height, transform.boundsHeight) : height;
        break; }
      case 'OBS_BOUNDS_SCALE_TO_HEIGHT': {
        height = transform.boundsHeight;
        width = height / baseHeight * baseWidth;
        width = transform.cropToBounds ? Math.min(width, transform.boundsWidth) : width;
        break; }
      case 'OBS_BOUNDS_SCALE_INNER': {
        const scale = Math.min(transform.boundsWidth / baseWidth, transform.boundsHeight / baseHeight);
        width = baseWidth * scale;
        height = baseHeight * scale;
        break; }
      case 'OBS_BOUNDS_SCALE_OUTER': {
        const scale = Math.max(transform.boundsWidth / baseWidth, transform.boundsHeight / baseHeight);
        width = baseWidth * scale;
        height = baseHeight * scale;

        if (transform.cropToBounds) {
          width = Math.min(width, transform.boundsWidth);
          height = Math.min(height, transform.boundsHeight);
        }
        break; }
      case 'OBS_BOUNDS_MAX_ONLY': {
        const scale = Math.min(transform.boundsWidth / baseWidth, transform.boundsHeight / baseHeight, 1);
        width = baseWidth * scale;
        height = baseHeight * scale;
        break; }
    }

    if (width != boundingWidth) {
      if (transform.boundsAlignment & 1) {
        // keep;
      } else if (transform.boundsAlignment & 2) {
        left += boundingWidth - width;
      } else {
        left += (boundingWidth - width) / 2;
      }
    }

    if (height != boundingHeight) {
      if (transform.boundsAlignment & 4) {
        // keep;
      } else if (transform.boundsAlignment & 8) {
        top += boundingHeight - height;
      } else {
        top += (boundingHeight - height) / 2;
      }
    }
  }

  const positionOffset = getAnchorOffset(transform.alignment, boundingWidth, boundingHeight);
  left += positionOffset.offsetX;
  top += positionOffset.offsetY;

  return { left, top, width, height };
}
