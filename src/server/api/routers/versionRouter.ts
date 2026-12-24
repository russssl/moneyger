import { Hono } from "hono";
import { authenticated, type AuthVariables } from "../authenticate";
import { isNewer } from "@/semver";
import { currentVersion, latestRelease } from "../services/version";

const versionRouter = new Hono<AuthVariables>();

versionRouter.get("/", authenticated, async (c) => {
  const version = currentVersion();
  const latest = latestRelease();
  return c.json({
    version,
    update: latest && isNewer(latest.version, version) ? latest : null,
  });
});

export default versionRouter;
