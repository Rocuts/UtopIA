'use client';

import { useTheme } from '@/components/providers/ThemeProvider';
import { cifrasLegales } from '@/components/workspace/cifras-legales';
import { useLanguage } from '@/context/LanguageContext';
import { DataRows, RadioGroup, Section } from '../Section';

export function AppearanceSection() {
  const { t, language, setLanguage } = useLanguage();
  const { theme, setTheme } = useTheme();
  const s = t.workspace.settings;
  return (
    <>
      <Section title={s.themeTitle} desc={s.themeDesc}>
        <RadioGroup
          legend={s.themeLegend}
          value={theme}
          onChange={setTheme}
          options={[
            { value: 'light', label: s.themeLight },
            { value: 'dark', label: s.themeDark },
            { value: 'system', label: s.themeSystem },
          ]}
        />
      </Section>
      <Section title={s.languageTitle} desc={s.languageDesc}>
        <RadioGroup
          legend={s.languageLegend}
          value={language}
          onChange={setLanguage}
          options={[
            { value: 'es', label: 'Español' },
            { value: 'en', label: 'English' },
          ]}
        />
      </Section>
      <Section title={s.figuresTitle} desc={s.figuresDesc}>
        <DataRows
          rows={cifrasLegales(language).map((c) => ({
            key: c.clave,
            label: c.nombre,
            detail: c.detalle,
            value: c.valor ?? 'N/D',
          }))}
        />
      </Section>
    </>
  );
}
