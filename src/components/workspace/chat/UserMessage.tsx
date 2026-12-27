'use client';

import { Question, Turn } from './Conversation';
import { formatTime } from './utils';
import type { ChatMessage } from '../types';

export function UserMessage({
  message,
  language,
}: {
  message: ChatMessage;
  language: 'es' | 'en';
}) {
  return (
    <Turn
      from="user"
      language={language}
      time={<time dateTime={message.timestamp}>{formatTime(message.timestamp)}</time>}
    >
      <Question className="text-md">{message.content ?? ''}</Question>
    </Turn>
  );
}
