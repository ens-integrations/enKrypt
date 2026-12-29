import { afterEach, describe, it, expect, vi } from "vitest";
import { encodeAbiParameters, type Hex } from "viem";
import ENSResolver from "../src/ens";

describe("ENS Name resolving", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // the tests container
  it("it should properly resolve address", { timeout: 20_000 }, async () => {
    const resolver = new ENSResolver({
      node: "https://nodes.mewapi.io/rpc/eth",
    });
    await resolver.init();
    let address = await resolver.resolveAddress("test.eth", "ETH");
    expect(address).to.be.eq("0x54fd548fFD6Ff54943d6863F1d485Cc2Fb495574");
    address = await resolver.resolveAddress("1.offchainexample.eth", "ETH");
    expect(address).to.be.eq("0x41563129cDbbD0c5D3e1c86cf9563926b243834d");
  });

  it(
    "it should resolve through the ENS universal resolver",
    { timeout: 20_000 },
    async () => {
      const resolver = new ENSResolver({
        node: "https://nodes.mewapi.io/rpc/eth",
      });
      await resolver.init();
      // resolves to 0x1111... when the universal resolver is not used
      const address = await resolver.resolveAddress(
        "ur.integration-tests.eth",
        "ETH",
      );
      expect(address).to.be.eq("0x2222222222222222222222222222222222222222");
    },
  );

  it("it should properly reverse resolve", { timeout: 10_000 }, async () => {
    const resolver = new ENSResolver({
      node: "https://nodes.mewapi.io/rpc/eth",
    });
    await resolver.init();
    const name = await resolver.resolveReverseName(
      "0xd8da6bf26964af9d7eed9e03e53415d37aa96045",
    );
    expect(name).to.be.eq("vitalik.eth");
  });

  it("it should return null if not found", { timeout: 10_000 }, async () => {
    const resolver = new ENSResolver({
      node: "https://nodes.mewapi.io/rpc/eth",
    });
    await resolver.init();
    const name = await resolver.resolveReverseName(
      "0xe5dc07bdcdb8c98850050c7f67de7e164b1ea392",
    );
    expect(name).to.be.eq(null);
    const address = await resolver.resolveAddress("sdfsfsdfsdfsdf.eth", "ETH");
    expect(address).to.be.eq(null);
  });

  it("it should support two-letter TLDs", () => {
    const resolver = new ENSResolver({
      node: "https://nodes.mewapi.io/rpc/eth",
    });
    expect(resolver.isSupportedName("vitalik.eth")).to.be.eq(true);
    expect(resolver.isSupportedName("ses.fkey.id")).to.be.eq(true);
    expect(resolver.isSupportedName("a.co")).to.be.eq(true);
    expect(resolver.isSupportedName("vitalik")).to.be.eq(false);
  });

  it("it should only return valid P2PKH, P2SH and SegWit v0 records", async () => {
    const resolver = new ENSResolver({
      node: "https://nodes.mewapi.io/rpc/eth",
    });
    await resolver.init();
    const resolveRecord = (record: Hex, coin: "BTC" | "LTC") => {
      resolver.ENSProvider.getEnsAddress = async () => record;
      return resolver.resolveAddress("test.eth", coin);
    };
    const program = "ab".repeat(32);
    expect(await resolveRecord(`0x0020${program}`, "BTC")).to.be.eq(
      "bc1q4w46h2at4w46h2at4w46h2at4w46h2at4w46h2at4w46h2at4w4s37xqmw",
    );
    expect(
      await resolveRecord(`0x76a914${"ab".repeat(20)}88ac`, "BTC"),
    ).to.match(/^1/);
    expect(await resolveRecord(`0xa914${"ab".repeat(20)}87`, "BTC")).to.match(
      /^3/,
    );
    // Taproot
    expect(await resolveRecord(`0x5120${program}`, "BTC")).to.be.eq(null);
    expect(await resolveRecord(`0x5120${program}`, "LTC")).to.be.eq(null);
    // length byte does not match the data
    expect(await resolveRecord(`0x0014${program}`, "BTC")).to.be.eq(null);
  });

  it("it should retry when the node is rate limiting", async () => {
    const address = "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045";
    const result = encodeAbiParameters(
      [{ type: "bytes" }, { type: "address" }],
      [encodeAbiParameters([{ type: "address" }], [address]), address],
    );
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(async () =>
        Response.json(
          {
            jsonrpc: "2.0",
            id: 1,
            error: { code: -500, message: "too many requests" },
          },
          { status: 429 },
        ),
      )
      .mockImplementation(async () =>
        Response.json({ jsonrpc: "2.0", id: 1, result }),
      );
    vi.stubGlobal("fetch", fetchMock);
    const resolver = new ENSResolver({ node: "https://node.example" });
    await resolver.init();
    expect(await resolver.resolveAddress("vitalik.eth", "ETH")).to.be.eq(
      address,
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it(
    "it should throw when a CCIP Read gateway is down",
    { timeout: 20_000 },
    async () => {
      const node = "https://nodes.mewapi.io/rpc/eth";
      const realFetch = globalThis.fetch;
      vi.stubGlobal("fetch", async (url: string, init?: RequestInit) =>
        url.startsWith(node)
          ? realFetch(url, init)
          : new Response("", { status: 503 }),
      );
      const resolver = new ENSResolver({ node });
      await resolver.init();
      await expect(
        resolver.resolveAddress("test.offchaindemo.eth", "ETH"),
      ).rejects.toThrow("reverted");
    },
  );
});
