import type { BrowserContext, WebSocketRoute } from "@playwright/test";

// Stands in for Supabase Realtime, so the phone remote, the presenter on another computer and the Live page can be
// tested without the live database: each browser context's socket is joined here, and a broadcast goes to the others.
type Payload = { event: string; payload: Record<string, unknown> };
type Socket = { ws: WebSocketRoute; topics: Map<string, string>; list: boolean };

export class Relay {
  sent: { from: string; topic: string; event: string; payload: Record<string, unknown>; bytes: number }[] = [];
  drop: ((from: string, m: Payload) => boolean) | null = null;   // lose these messages
  refusePrivate = false;   // answer like a database without the private channel's rules
  host = "";
  private sockets = new Set<Socket>();

  async join(ctx: BrowserContext, from: string) {
    await ctx.route(/\/(rest|auth)\/v1\//, (r) => r.fulfill({ json: [] }));
    await ctx.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
      this.host = new URL(ws.url()).hostname;
      const me: Socket = { ws, topics: new Map(), list: false };
      this.sockets.add(me);
      ws.onClose(() => { this.sockets.delete(me); });
      ws.onMessage((raw) => {
        const m = JSON.parse(String(raw));
        me.list = Array.isArray(m);
        const [joinRef, ref, topic, event, payload] = me.list ? m : [m.join_ref, m.ref, m.topic, m.event, m.payload];
        const reply = (status: string, response: object) => this.send(me, joinRef, ref, topic, "phx_reply", { status, response });
        const name = `${topic}${me.topics.get(`private:${topic}`) ? " (private)" : ""}`;
        if (event === "phx_join") {
          const isPrivate = !!payload.config?.private;
          if (isPrivate && this.refusePrivate) { reply("error", { reason: "Unauthorized: You do not have permissions to read from this Channel topic" }); return; }
          me.topics.set(topic, joinRef);
          if (isPrivate) me.topics.set(`private:${topic}`, "yes"); else me.topics.delete(`private:${topic}`);
          reply("ok", { postgres_changes: [] });
        } else if (event === "phx_leave") { me.topics.delete(topic); reply("ok", {}); }
        else if (event === "heartbeat") reply("ok", {});
        else if (event === "broadcast") {
          this.sent.push({ from, topic: name, event: payload.event, payload: payload.payload, bytes: String(raw).length });
          if (this.drop?.(from, payload)) return;
          for (const s of this.sockets) if (s !== me && s.topics.has(topic)) this.send(s, s.topics.get(topic)!, null, topic, "broadcast", payload);
        }
      });
    });
  }

  private send(s: Socket, joinRef: string | null, ref: string | null, topic: string, event: string, payload: object) {
    try { s.ws.send(JSON.stringify(s.list ? [joinRef, ref, topic, event, payload] : { join_ref: joinRef, ref, topic, event, payload })); } catch { /* closed */ }
  }
}
