import { describe, it, expect } from "vitest";
import ENSResolver from "../src/ens";

describe("ENS Name resolving", () => {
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
});
