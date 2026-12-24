import { createPublicClient, hexToBytes, http, type HttpTransport } from "viem";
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
      }),
    });
  }

  public async resolveReverseName(address: string): Promise<string | null> {
    return this.ENSProvider.getEnsName({ address: address as `0x${string}` });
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
      return this.ENSProvider.getEnsAddress({ name: normalizedName });
    }
    if (!NON_ETH_COIN_TYPES.includes(coinType)) return null;
    // records for other coins are stored as raw bytes
    const record = await this.ENSProvider.getEnsAddress({
      name: normalizedName,
      coinType: BigInt(coinType),
    });
    return record
      ? getCoderByCoinType(coinType).encode(hexToBytes(record))
      : null;
  }

  // eslint-disable-next-line class-methods-use-this
  public isSupportedName(name: string): boolean {
    return getTLD(name).length > 2;
  }
}

export default ENSResolver;
