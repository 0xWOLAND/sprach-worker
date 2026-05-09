import init, { OpLog, Branch } from "diamond-types-web"
import wasm from "diamond-types-web/dt_bg.wasm"

await init(wasm)

export class Doc {
	constructor(state, env) {
		this.state = state
		this.clients = new Set()
		this.oplog = null
	}

	async load() {
		if (this.oplog) return this.oplog

		const bytes = await this.state.storage.get("oplog")
		this.oplog = bytes ? OpLog.fromBytes(bytes) : new OpLog("server")

		await this.state.storage.put("oplog", this.oplog.toBytes())
		return this.oplog
	}

	async fetch(request) {
		const path = new URL(request.url).pathname
		const oplog = await this.load()

		if (path === "/connect") {
			if (request.headers.get("Upgrade") !== "websocket") {
				return Response.json({ error: "Expected websocket" }, { status: 426 })
			}

			const pair = new WebSocketPair()
			const [client, server] = Object.values(pair)

			server.accept()
			this.clients.add(server)
			server.send(oplog.toBytes())

			server.addEventListener("message", async (event) => {
				const patch = new Uint8Array(event.data)

				oplog.addFromBytes(patch)
				await this.state.storage.put("oplog", oplog.toBytes())

				for (const ws of this.clients) {
					if (ws !== server && ws.readyState === WebSocket.OPEN) ws.send(patch)
				}
			})

			server.addEventListener("close", () => this.clients.delete(server))
			server.addEventListener("error", () => this.clients.delete(server))

			return new Response(null, { status: 101, webSocket: client })
		}

		if (path === "/get") {
			return Response.json({ text: Branch.all(oplog).get() })
		}

		return Response.json({ error: "not found" }, { status: 404 })
	}
}

export default {
	async fetch(request, env) {
		const url = new URL(request.url)

		if (url.pathname === "/create") {
			const id = crypto.randomUUID()
			const stub = env.DOC.get(env.DOC.idFromName(id))
			await stub.fetch("http://doc/init")
			return Response.json({ docid: id })
		}

		const id = request.headers.get("docid")
		if (!id) return Response.json({ error: "missing docid" }, { status: 400 })

		const stub = env.DOC.get(env.DOC.idFromName(id))
		return stub.fetch(request)
	},
}