import {
  BaseError,
  ContractFunctionRevertedError,
  createPublicClient,
  hexToBytes,
  http,
  HttpRequestError,
  type HttpTransport,
  stringToHex,
} from "viem";
import { mainnet } from "viem/chains";
import { normalize } from "viem/ens";
import {
  coinNameToTypeMap,
  getCoderByCoinType,
} from "@ensdomains/address-encoder";
import { BaseResolver, CoinType } from "../types";
import { ENSOptions } from "./types";
import { getTLD } from "../utils";

// Callers pass their network name as the coin, and for some networks (BNB, AVAX)
// that is another chain's record. Coins not listed here resolve to null, so
// callers fall back to the ETH address.
const NON_ETH_COIN_TYPES: number[] = [
  coinNameToTypeMap.btc,
  coinNameToTypeMap.ltc,
  coinNameToTypeMap.doge,
];

// Universal Resolver errors that mean "no record".
const NOT_FOUND_ERRORS: string[] = [
  "ResolverError",
  "ResolverNotContract",
  "ResolverNotFound",
  "ReverseAddressMismatch",
  "UnsupportedResolverProfile",
];

// When a CCIP Read gateway fails, viem hands one of its own error messages to
// the resolver, and the call reverts with it. That does not mean "no record".
const GATEWAY_ERRORS: string[] = [
  new HttpRequestError({ url: "" }).shortMessage,
  "Offchain gateway response is malformed",
].map((message) => stringToHex(message).slice(2));

const nullIfNotFound = (error: unknown): null => {
  const revert =
    error instanceof BaseError &&
    error.walk((e) => e instanceof ContractFunctionRevertedError);
  if (
    revert instanceof ContractFunctionRevertedError &&
    NOT_FOUND_ERRORS.includes(revert.data?.errorName ?? "") &&
    !GATEWAY_ERRORS.some((message) => revert.raw?.includes(message))
  )
    return null;
  throw error;
};

// P2PKH, P2SH and SegWit version 0 scripts. The address encoder also accepts
// Taproot and SegWit scripts of the wrong length.
const isSupportedScript = (script: Uint8Array): boolean => {
  if (script[0] === 0x00)
    return (
      (script[1] === 20 || script[1] === 32) && script.length === script[1] + 2
    );
  return script[0] === 0x76 || script[0] === 0xa9;
};

class ENSResolver implements BaseResolver {
  options: ENSOptions;

  name: string;

  ENSProvider: ReturnType<
    typeof createPublicClient<HttpTransport, typeof mainnet>
  >;

  constructor(options: ENSOptions) {
    this.options = options;
    this.name = "ens";
  }

  public async init(): Promise<void> {
    this.ENSProvider = createPublicClient({
      chain: mainnet,
      transport: http(this.options.node, {
        fetchOptions: {
          headers: {
            "user-agent": "enkrypt/name-resolver",
          },
        },
        // viem does not retry a 429 whose body has an unknown JSON-RPC error
        // code, but it does retry this error
        onFetchResponse: ({ status }) => {
          if (status === 429)
            throw new HttpRequestError({ status, url: this.options.node });
        },
      }),
    });
  }

  public async resolveReverseName(address: string): Promise<string | null> {
    return this.ENSProvider.getEnsName({
      address: address as `0x${string}`,
      strict: true,
    }).catch(nullIfNotFound);
  }

  public async resolveAddress(
    name: string,
    coin: CoinType = "ETH",
  ): Promise<string | null> {
    let normalizedName: string;
    try {
      normalizedName = normalize(name);
    } catch {
      return null; // not a valid ENS name
    }
    const coinType: number =
      coinNameToTypeMap[coin.toLowerCase()] ?? coinNameToTypeMap.eth;
    if (coinType === coinNameToTypeMap.eth) {
      return this.ENSProvider.getEnsAddress({
        name: normalizedName,
        strict: true,
      }).catch(nullIfNotFound);
    }
    if (!NON_ETH_COIN_TYPES.includes(coinType)) return null;
    // records for other coins are stored as raw bytes
    const record = await this.ENSProvider.getEnsAddress({
      name: normalizedName,
      coinType: BigInt(coinType),
      strict: true,
    }).catch(nullIfNotFound);
    if (!record) return null;
    const script = hexToBytes(record);
    return isSupportedScript(script)
      ? getCoderByCoinType(coinType).encode(script)
      : null;
  }

  // eslint-disable-next-line class-methods-use-this
  public isSupportedName(name: string): boolean {
    return getTLD(name).length > 2;
  }
}

export default ENSResolver;
