import { Hono } from "hono";
import { authenticated, type AuthVariables } from "../authenticate";
import { currentVersion, isNewer, latestRelease } from "../services/version";

const versionRouter = new Hono<AuthVariables>();

versionRouter.get("/", authenticated, async (c) => {
  const version = currentVersion();
  const latest = await latestRelease();
  return c.json({
    version,
    update: latest && isNewer(latest.version, version) ? latest : null,
  });
});

export default versionRouter;
