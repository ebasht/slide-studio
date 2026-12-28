export type PublicBookingTestClient = {
  ip: string;
  clientId: string;
};

const globalForTest = globalThis as typeof globalThis & {
  ssPublicBookingTestClient?: PublicBookingTestClient;
};

export function setPublicBookingTestClient(client: PublicBookingTestClient) {
  globalForTest.ssPublicBookingTestClient = client;
}

export function readPublicBookingTestClient() {
  return globalForTest.ssPublicBookingTestClient ?? null;
}
