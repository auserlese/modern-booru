import { runMoebooruSuite } from "../../../test/moebooru-suite";
import { yandereCredential } from "./yandere.adapter";

runMoebooruSuite({
  id: "yandere",
  name: "yande.re",
  salt: "choujin-steiner--%PASSWORD%--",
  credential: yandereCredential,
  pageUrl: (origin, id) => `${origin}/post/show/${id}`,
});
