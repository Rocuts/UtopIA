'use client';

import { STARTER_PROMPTS } from './constants';

/** Consultas de ejemplo: al elegir una, queda escrita para poder ajustarla. */
export function StarterChips({
  useCase,
  language,
  onPick,
}: {
  useCase: string;
  language: 'es' | 'en';
  onPick: (prompt: string) => void;
}) {
  const list = (STARTER_PROMPTS[useCase] ?? STARTER_PROMPTS.default)[language];
  return (
    <section className="py-5">
      <h2 className="text-sm font-medium text-n-1000">
        {language === 'es' ? 'Consultas de ejemplo' : 'Example questions'}
      </h2>
      <ul className="mt-2 border-t border-n-200">
        {list.map((prompt) => (
          <li key={prompt} className="border-b border-n-200">
            <button
              type="button"
              onClick={() => onPick(prompt)}
              className="min-h-10 w-full py-2.5 text-left text-md text-n-800 hover:bg-n-50 hover:text-n-1000 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold-500"
            >
              {prompt}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
