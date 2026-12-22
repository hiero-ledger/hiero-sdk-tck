import { generateKeyPairSync, randomBytes, sign } from "node:crypto";

// DER tags
const INTEGER = 0x02;
const BIT_STRING = 0x03;
const PRINTABLE_STRING = 0x13;
const SEQUENCE = 0x30;
const SET = 0x31;

// OID 2.5.4.3 (commonName)
const COMMON_NAME = Buffer.from("0603550403", "hex");
// AlgorithmIdentifier of sha384WithRSAEncryption, as in node certificates
const SHA384_WITH_RSA = Buffer.from("300d06092a864886f70d01010c0500", "hex");
// From 2024-01-01 to 9999-12-31, RFC 5280's date for "no expiration"
const VALIDITY = Buffer.from(
  "3020170d3234303130313030303030305a180f39393939313233313233353935395a",
  "hex",
);

// A DER tag-length-value; certificates here are shorter than 64 KiB
const tlv = (tag: number, ...content: Buffer[]): Buffer => {
  const value = Buffer.concat(content);
  const length = value.length;
  const header =
    length < 0x80
      ? [tag, length]
      : length < 0x100
        ? [tag, 0x81, length]
        : [tag, 0x82, length >> 8, length & 0xff];
  return Buffer.concat([Buffer.from(header), value]);
};

/**
 * Returns a new self-signed X.509 certificate with an RSA-3072 key and a
 * random subject, DER-encoded as a hex string. Consensus nodes reject a gossip
 * CA certificate whose subject another node that is not deleted already uses,
 * so every node a test creates needs a certificate of its own.
 */
export const generateGossipCaCertificate = (): string => {
  const { publicKey, privateKey } = generateKeyPairSync("rsa", {
    modulusLength: 3072,
  });
  const commonName = `tck-node-${randomBytes(8).toString("hex")}`;
  const name = tlv(
    SEQUENCE,
    tlv(
      SET,
      tlv(
        SEQUENCE,
        COMMON_NAME,
        tlv(PRINTABLE_STRING, Buffer.from(commonName)),
      ),
    ),
  );
  // Version 1, no extensions: serial number 1, this name as issuer and subject
  const tbsCertificate = tlv(
    SEQUENCE,
    tlv(INTEGER, Buffer.from([1])),
    SHA384_WITH_RSA,
    name,
    VALIDITY,
    name,
    publicKey.export({ type: "spki", format: "der" }),
  );
  const signature = sign("sha384", tbsCertificate, privateKey);
  return tlv(
    SEQUENCE,
    tbsCertificate,
    SHA384_WITH_RSA,
    tlv(BIT_STRING, Buffer.from([0]), signature),
  ).toString("hex");
};
