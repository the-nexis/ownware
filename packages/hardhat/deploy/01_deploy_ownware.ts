import { deployScript, artifacts } from "../rocketh/deploy.js";

export default deployScript(
  async env => {
    const { deployer } = env.namedAccounts;
    const registry = await env.deploy("ProductRegistry", { account: deployer, artifact: artifacts.ProductRegistry });
    const license = await env.deploy("SoftwareLicense", {
      account: deployer,
      artifact: artifacts.SoftwareLicense,
      args: [registry.address],
    });
    await env.deploy("LicenseMarket", {
      account: deployer,
      artifact: artifacts.LicenseMarket,
      args: [license.address],
    });
  },
  { tags: ["Ownware"] },
);
