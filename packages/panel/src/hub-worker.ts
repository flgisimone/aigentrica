// F158-09: the hub as a SharedWorker, one for every page of this browser on the panel's address. Its file has a hash in
// the name, so a page loaded after an update takes a new one.
import { browserEnv, createHub, type Port } from "@/lib/hub";

const connect = createHub(browserEnv);
// The page's tsconfig has the DOM types only: this is the one name of the worker's scope used here.
(self as unknown as { onconnect: (event: MessageEvent) => void }).onconnect = (event) => connect(event.ports[0] as unknown as Port);
