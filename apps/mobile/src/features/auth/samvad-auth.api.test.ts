import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

type UploadCallOptions = {
  fieldName?: string;
  headers?: Record<string, string>;
  httpMethod?: string;
  mimeType?: string;
  parameters?: Record<string, string>;
  signal?: AbortSignal;
  uploadType?: number;
};

type UploadResultStub = {
  body: string;
  headers: Record<string, string>;
  status: number;
};

const fileUploadMock = vi.hoisted(() =>
  vi.fn<
    (url: string, options: UploadCallOptions) => Promise<UploadResultStub>
  >(),
);

vi.mock('expo-file-system', () => ({
  File: class MockFile {
    exists: boolean;
    name: string;
    size: number;
    type: string;
    uri: string;

    constructor(uri: string) {
      this.uri = uri;
      this.exists = !uri.includes('missing');
      this.name = uri.split('/').pop() ?? '';
      this.size = this.exists ? 8 : 0;
      this.type = uri.endsWith('.png') ? 'image/png' : 'audio/mp4';
    }

    upload(url: string, options: UploadCallOptions) {
      return fileUploadMock(url, options);
    }
  },
  UploadType: {
    BINARY_CONTENT: 0,
    MULTIPART: 1,
  },
}));

import {
  getSamvadHostApplicationStatus,
  uploadSamvadKycDocument,
  uploadSamvadVoiceRecording,
  verifyFirebasePhoneIdentity,
} from './samvad-auth.api';

describe('Samvad KYC document upload', () => {
  beforeEach(() => {
    fileUploadMock.mockReset();
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('streams the selected image with the native multipart uploader', async () => {
    fileUploadMock.mockResolvedValue({
      body: JSON.stringify({ uploaded: true }),
      headers: {},
      status: 200,
    });

    await expect(
      uploadSamvadKycDocument('access-token', {
        cropLabel: 'Identity photo ready',
        localUri: 'file:///mock/978.png',
        previewUri: 'file:///mock/978.png',
        sourceName: '978.png',
      }),
    ).resolves.toEqual({ uploaded: true });

    const [url, options] = fileUploadMock.mock.calls[0] ?? [];

    expect(url).toContain('/hosts/application/id-document');
    expect(options).toMatchObject({
      fieldName: 'document',
      headers: { Authorization: 'Bearer access-token' },
      httpMethod: 'POST',
      mimeType: 'image/png',
      parameters: { consent: 'true' },
      uploadType: 1,
    });
    expect(options?.signal).toBeInstanceOf(AbortSignal);
  });

  it('fails clearly when the selected local image cannot be read', async () => {
    await expect(
      uploadSamvadKycDocument('access-token', {
        cropLabel: 'Identity photo ready',
        localUri: 'file:///mock/missing.jpg',
        previewUri: 'file:///mock/missing.jpg',
        sourceName: 'missing.jpg',
      }),
    ).rejects.toThrow(
      'The selected identity document could not be read. Choose it again.',
    );
    expect(fileUploadMock).not.toHaveBeenCalled();
  });

  it('streams a voice recording directly to its presigned URL', async () => {
    fileUploadMock.mockResolvedValue({ body: '', headers: {}, status: 200 });

    await expect(
      uploadSamvadVoiceRecording(
        'file:///mock/voice-intro.m4a',
        'https://storage.example.test/signed-upload',
      ),
    ).resolves.toBeUndefined();

    const [url, options] = fileUploadMock.mock.calls[0] ?? [];

    expect(url).toBe('https://storage.example.test/signed-upload');
    expect(options).toMatchObject({
      headers: { 'Content-Type': 'audio/mp4' },
      httpMethod: 'PUT',
      mimeType: 'audio/mp4',
      uploadType: 0,
    });
    expect(options?.signal).toBeInstanceOf(AbortSignal);
  });

  it('sends the installation fingerprint and push token during OTP verification', async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        new Response(JSON.stringify({ profile: null, tokens: {}, user: {} }), {
          status: 201,
        }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await verifyFirebasePhoneIdentity({
      deviceFingerprint: 'install-device-123456',
      fcmToken: 'fcm-device-token-123456',
      idToken: 'firebase-token',
      phoneNumber: '+918522871775',
    });

    const requestBody = fetchMock.mock.calls[0]?.[1]?.body;

    expect(typeof requestBody).toBe('string');
    if (typeof requestBody !== 'string') {
      throw new TypeError('Expected the request body to be JSON.');
    }

    expect(JSON.parse(requestBody) as unknown).toEqual({
      deviceFingerprint: 'install-device-123456',
      fcmToken: 'fcm-device-token-123456',
      idToken: 'firebase-token',
      phoneNumber: '+918522871775',
    });
  });

  it('does not use a cached host application status response', async () => {
    const fetchMock = vi.fn<
      (input: RequestInfo | URL, init?: RequestInit) => Promise<Response>
    >(() =>
      Promise.resolve(
        new Response(
          JSON.stringify({
            rejectionReason: 'Identity image is unclear.',
            status: 'REJECTED',
            updatedAt: '2026-11-09T14:42:35.401Z',
          }),
          { status: 200 },
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    await getSamvadHostApplicationStatus('access-token');

    expect(fetchMock.mock.calls[0]?.[1]?.cache).toBe('no-store');
  });
});
