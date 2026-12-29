import { JSONRPCRequest } from "@services/Client";

export const setOperator = async (
  mochaTestContext: any,
  accountId: string,
  privateKey: string,
  mirrorRestUrl = process.env.MIRROR_NODE_REST_URL,
  signal?: AbortSignal,
) => {
  // creates or reuses a client for this session with the provided operator
  await JSONRPCRequest(
    mochaTestContext,
    "setup",
    {
      operatorAccountId: accountId,
      operatorPrivateKey: privateKey,
      nodeIp: process.env.NODE_IP,
      nodeAccountId: process.env.NODE_ACCOUNT_ID,
      mirrorNetworkIp: process.env.MIRROR_NETWORK,
      // The JS adapter expects the full REST base path, separate from mirror gRPC.
      ...(process.env.TCK_SETUP_MIRROR_REST === "true" &&
        mirrorRestUrl && {
          mirrorNodeRestUrl: `${mirrorRestUrl.replace(/\/+$/, "")}/api/v1`,
        }),
    },
    signal,
  );
};

export const setOperatorForExistingSession = async (
  mochaTestContext: any,
  accountId: string,
  privateKey: string,
) => {
  // updates the operator/payer for the existing session client
  await JSONRPCRequest(mochaTestContext, "setOperator", {
    operatorAccountId: accountId,
    operatorPrivateKey: privateKey,
  });
};
