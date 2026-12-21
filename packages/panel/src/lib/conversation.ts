// What the Conversation view shows (F145-11): the session, its channels and the messages of one, with the search. Pure,
// like model.ts, which reads the messages.
import { conversation, searchMessages, usedDepartments, type LiveSession, type Message } from "./model.ts";

/**
 * The session to show (§1.5, one at a time): the address's, else the newest when several are live and the history can
 * tell them apart, else "" for the current one, read from the live state.
 */
export const shownSession = (asked: string | null, live: readonly Pick<LiveSession, "session">[], historyOn: boolean): string => asked ?? (live.length > 1 && historyOn ? live[0]!.session : "");

export interface ChannelView {
  /** "" is the whole session, then one per department used. */
  channels: string[];
  channel: string;
  messages: Message[];
  /** The messages that match the search, all of them without one. */
  shown: Message[];
  searching: boolean;
  /** The time of the last message, "" without any. */
  latest: string;
}

/** One channel of a session; an unknown one leads to the whole session. No source yet: no messages. */
export function channelView(source: Parameters<typeof conversation>[0] | null, asked: string, q: string): ChannelView {
  const channels = ["", ...usedDepartments(source?.activity ?? [])];
  const channel = channels.includes(asked) ? asked : "";
  const messages = source ? conversation(source, { dept: channel }) : [];
  const searching = q.trim() !== "";
  return { channels, channel, messages, shown: searching ? searchMessages(messages, q) : messages, searching, latest: messages.at(-1)?.time ?? "" };
}
