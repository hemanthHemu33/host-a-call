import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { createAgoraRtcEngine } from 'react-native-agora';

const mock = vi.hoisted(() => ({
  state: 'active',
  platform: 'ios',
  activated: false,
  supported: true,
  autoSupported: true,
  setup: vi.fn<(_options: unknown) => boolean>(() => true),
  start: vi.fn(() => true),
  stop: vi.fn(),
  dispose: vi.fn(),
  register: vi.fn(),
  unregister: vi.fn(),
}));
vi.mock('react-native', () => ({
  AppState: {
    get currentState() {
      return mock.state;
    },
  },
  Platform: {
    get OS() {
      return mock.platform;
    },
  },
}));

import {
  isIosCallPictureInPictureActive,
  prepareIosCallPictureInPicture,
  startIosCallPictureInPicture,
  stopIosCallPictureInPicture,
} from './ios-call-pip';

const controller = {
  pipIsSupported: () => mock.supported,
  pipIsAutoEnterSupported: () => mock.autoSupported,
  isPipActivated: () => mock.activated,
  pipSetup: mock.setup,
  pipStart: mock.start,
  pipStop: mock.stop,
  pipDispose: mock.dispose,
  registerPipStateChangedObserver: mock.register,
  unregisterPipStateChangedObserver: mock.unregister,
};
const engine = { getAgoraPip: () => controller } as unknown as ReturnType<
  typeof createAgoraRtcEngine
>;

describe('iOS call picture-in-picture', () => {
  beforeEach(() => {
    stopIosCallPictureInPicture();
    vi.clearAllMocks();
    mock.state = 'active';
    mock.platform = 'ios';
    mock.activated = false;
    mock.supported = true;
    mock.autoSupported = true;
    mock.setup.mockReturnValue(true);
    mock.start.mockReturnValue(true);
  });
  afterEach(() => {
    stopIosCallPictureInPicture();
    vi.useRealTimers();
  });

  it('prepares automatic entry without assuming native activation', () => {
    const stopped = vi.fn();
    prepareIosCallPictureInPicture(
      engine,
      'call-a',
      'channel',
      123,
      456,
      stopped,
    );
    expect(mock.start).not.toHaveBeenCalled();
    expect(mock.setup).toHaveBeenCalledWith(
      expect.objectContaining({ autoEnterEnabled: true }),
    );
    mock.state = 'background';
    expect(isIosCallPictureInPictureActive('call-a')).toBe(false);
    expect(stopped).not.toHaveBeenCalled();
  });

  it('does not claim automatic continuation on unsupported devices', () => {
    mock.autoSupported = false;
    expect(
      prepareIosCallPictureInPicture(engine, 'a', 'channel', 1, 2, vi.fn()),
    ).toBe(false);
    mock.state = 'background';
    expect(isIosCallPictureInPictureActive('a')).toBe(false);
  });

  it('keeps video when automatic picture-in-picture activates', () => {
    const stopped = vi.fn();
    prepareIosCallPictureInPicture(
      engine,
      'call-a',
      'channel',
      123,
      456,
      stopped,
    );
    mock.state = 'background';
    expect(isIosCallPictureInPictureActive('call-a')).toBe(false);
    mock.activated = true;
    expect(stopped).not.toHaveBeenCalled();
    expect(isIosCallPictureInPictureActive('call-a')).toBe(true);
  });

  it('updates the prepared stream when the peer changes and ignores the old observer', () => {
    const firstStopped = vi.fn();
    const nextStopped = vi.fn();
    prepareIosCallPictureInPicture(
      engine,
      'call-a',
      'channel',
      123,
      456,
      firstStopped,
    );
    const observer = mock.register.mock.calls[0][0] as {
      onPipStateChanged: (state: number) => void;
    };
    prepareIosCallPictureInPicture(
      engine,
      'call-a',
      'channel',
      123,
      789,
      nextStopped,
    );
    expect(mock.setup).toHaveBeenCalledTimes(2);
    expect(mock.unregister).toHaveBeenCalledOnce();
    observer.onPipStateChanged(2);
    expect(firstStopped).not.toHaveBeenCalled();
    expect(nextStopped).not.toHaveBeenCalled();
  });

  it('uses the active call stream and permits continuation only after native activation', () => {
    const stopped = vi.fn();
    startIosCallPictureInPicture(
      engine,
      'call-a',
      'channel',
      123,
      456,
      stopped,
    );
    expect(mock.setup).toHaveBeenCalledWith(
      expect.objectContaining({
        contentView: 0,
        videoStreams: [
          {
            connection: { channelId: 'channel', localUid: 123 },
            canvas: { uid: 456 },
          },
        ],
      }),
    );
    expect(mock.setup.mock.calls[0][0]).not.toHaveProperty('sourceContentView');
    expect(isIosCallPictureInPictureActive('call-a')).toBe(false);
    mock.activated = true;
    expect(isIosCallPictureInPictureActive('call-a')).toBe(true);
    expect(isIosCallPictureInPictureActive('another-call')).toBe(false);
    const observer = mock.register.mock.calls[0][0] as {
      onPipStateChanged: (state: number) => void;
    };
    observer.onPipStateChanged(1);
    expect(stopped).toHaveBeenCalledOnce();
    expect(stopped).toHaveBeenCalledWith(false);
    expect(isIosCallPictureInPictureActive('call-a')).toBe(false);
    observer.onPipStateChanged(2);
    expect(stopped).toHaveBeenCalledOnce();
  });

  it('cleans up when native setup or startup fails', () => {
    mock.start.mockReturnValue(false);
    expect(() => {
      startIosCallPictureInPicture(engine, 'a', 'channel', 1, 2, vi.fn());
    }).toThrow();
    expect(mock.unregister).toHaveBeenCalledOnce();
    expect(mock.dispose).toHaveBeenCalledOnce();
    expect(isIosCallPictureInPictureActive('a')).toBe(false);
  });

  it('reports an asynchronous native failure and releases its resources', () => {
    const stopped = vi.fn();
    startIosCallPictureInPicture(engine, 'a', 'channel', 1, 2, stopped);
    const observer = mock.register.mock.calls[0][0] as {
      onPipStateChanged: (state: number) => void;
    };
    observer.onPipStateChanged(2);
    expect(stopped).toHaveBeenCalledWith(true);
    expect(mock.dispose).toHaveBeenCalledOnce();
  });

  it('does not start from the background or on an unsupported device', () => {
    mock.state = 'background';
    expect(() => {
      startIosCallPictureInPicture(engine, 'a', 'channel', 1, 2, vi.fn());
    }).toThrow();
    mock.state = 'active';
    mock.supported = false;
    expect(() => {
      startIosCallPictureInPicture(engine, 'a', 'channel', 1, 2, vi.fn());
    }).toThrow();
    expect(mock.setup).not.toHaveBeenCalled();
  });
});
