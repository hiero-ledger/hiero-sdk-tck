import { proto } from "@hashgraph/proto";
import { PrivateKey, PublicKey } from "@hashgraph/sdk";

import consensusInfoClient from "@services/ConsensusInfoClient";
import { JSONRPCRequest } from "@services/Client";

import { keyTypeConvertFunctions } from "@constants/key-type";
import type { ScheduleSignature } from "@models/mirror-node-models/ScheduleSignature";

/**
 * Retrieves the encoded hexadecimal representation of a specified dynamic key
 * from an object data information in the consensus layer.
 *
 * @async
 * @param {string} consensusInfoClientMethod - The method name to call on the consensusInfoClient
 * to retrieve data (e.g., getAccountInfo, getTokenInfo).
 * @param {string} searchedId - The identifier (account ID, token ID, etc.) used to retrieve the desired information.
 * @param {string} searchedKey - The name of the dynamic key to retrieve (e.g., wipeKey, freezeKey).
 * @returns {Promise<string>} - A promise that resolves to the hexadecimal representation of the encoded key.
 */
export const getEncodedKeyHexFromKeyListConsensus = async (
  consensusInfoClientMethod: keyof typeof consensusInfoClient,
  searchedId: string,
  searchedKey: string,
): Promise<string> => {
  // Retrieve the desired data from consensus
  const data = await (
    consensusInfoClient[consensusInfoClientMethod] as (
      id: string,
    ) => Promise<any>
  )(searchedId);

  const protoKey = data[searchedKey]._toProtobufKey();
  let encodedKeyList;

  if (protoKey.thresholdKey) {
    encodedKeyList = proto.ThresholdKey.encode(protoKey.thresholdKey).finish();
  } else {
    encodedKeyList = proto.KeyList.encode(protoKey.keyList).finish();
  }

  const keyHex = Buffer.from(encodedKeyList).toString("hex");

  return keyHex;
};

/**
 * Retrieves the public key from the Mirror Node for a specified entity and key name.
 *
 * @async
 * @param {string} mirrorClientMethod - The name of the method to call on the mirror node client to retrieve data.
 * @param {string} searchedId - The identifier (account ID, token ID, etc.) used to retrieve the desired information.
 * @param {string} searchedKey - The name of the key to retrieve from the Mirror Node (e.g., fee_schedule_key, admin_key).
 * @returns {Promise<PublicKey>} - A promise that resolves to the public key object retrieved from the Mirror Node.
 */
export const getPublicKeyFromMirrorNode = async (
  keyMirrorNode: any,
): Promise<PublicKey | null> => {
  // If the key doesn't exist, it doesn't exist.
  if (keyMirrorNode === null) {
    return null;
  }

  // Use the appropriate key type function to convert the key
  return keyTypeConvertFunctions[
    keyMirrorNode._type as keyof typeof keyTypeConvertFunctions
  ](keyMirrorNode.key);
};

export const generateEd25519PrivateKey = async (
  thisContext: any,
): Promise<string> => {
  return (
    await JSONRPCRequest(thisContext, "generateKey", {
      type: "ed25519PrivateKey",
    })
  ).key;
};

export const generateEcdsaSecp256k1PrivateKey = async (
  thisContext: any,
): Promise<string> => {
  return (
    await JSONRPCRequest(thisContext, "generateKey", {
      type: "ecdsaSecp256k1PrivateKey",
    })
  ).key;
};

export const generateEd25519PublicKey = async (
  thisContext: any,
  fromKey?: string,
): Promise<string> => {
  return (
    await JSONRPCRequest(thisContext, "generateKey", {
      type: "ed25519PublicKey",
      fromKey,
    })
  ).key;
};

export const generateEcdsaSecp256k1PublicKey = async (
  thisContext: any,
  fromKey?: string,
): Promise<string> => {
  return (
    await JSONRPCRequest(thisContext, "generateKey", {
      type: "ecdsaSecp256k1PublicKey",
      fromKey,
    })
  ).key;
};

export const generateKeyList = async (
  thisContext: any,
  type: { type: string; threshold?: number; keys: { type: string }[] },
) => {
  return await JSONRPCRequest(thisContext, "generateKey", type);
};

export const generateEvmAddress = async (
  thisContext: any,
  fromKey?: string,
) => {
  return (
    await JSONRPCRequest(thisContext, "generateKey", {
      type: "evmAddress",
      fromKey,
    })
  ).key;
};

/**
 * Resolves a DER/raw public key or DER private key string into a PublicKey.
 */
export const resolvePublicKey = (keyString: string): PublicKey => {
  try {
    return PublicKey.fromString(keyString);
  } catch {
    return PrivateKey.fromStringDer(keyString).publicKey;
  }
};

/**
 * Checks whether any Mirror Node schedule signature matches the signer's
 * raw public key via its base64-encoded public_key_prefix.
 */
export const hasScheduleSignaturePrefix = (
  signatures: ScheduleSignature[] | undefined,
  signerKey: string,
): boolean => {
  if (!signatures?.length) {
    return false;
  }

  const rawPublicKey = Buffer.from(resolvePublicKey(signerKey).toBytesRaw());
  return signatures.some((sig) => {
    if (!sig.public_key_prefix) {
      return false;
    }
    const prefix = Buffer.from(sig.public_key_prefix, "base64");
    return (
      prefix.length > 0 &&
      prefix.length <= rawPublicKey.length &&
      rawPublicKey.subarray(0, prefix.length).equals(prefix)
    );
  });
};
