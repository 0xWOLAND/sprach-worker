const WebSocket = require("ws")
const readline = require("readline")
const { OpLog, Branch } = require("diamond-types-node")

const text = (oplog) => Branch.all(oplog).get()

async function main() {
	const docid = process.argv[2] ?? (
		await fetch("http://127.0.0.1:8787/create", { method: "POST" })
			.then((r) => r.json())
	).docid

	console.log("docid:", docid)

	const oplog = new OpLog("client-" + Math.random())

	const socket = new WebSocket("ws://127.0.0.1:8787/connect", {
		headers: { docid },
	})

	socket.on("message", (data) => {
		oplog.addFromBytes(new Uint8Array(data))
		console.log("\n" + text(oplog))
		rl.prompt()
	})

	socket.on("open", () => {
		console.log("connected")
		rl.prompt()
	})

	socket.on("error", console.error)

	const rl = readline.createInterface({
		input: process.stdin,
		output: process.stdout,
		prompt: "> ",
	})

	rl.on("line", (line) => {
		const before = oplog.getLocalVersion()

		oplog.ins(text(oplog).length, line + "\n")

		socket.send(oplog.getPatchSince(before))
		rl.prompt()
	})
}

main()