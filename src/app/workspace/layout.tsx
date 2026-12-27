'use client';

/**
 * Espacio de trabajo: franja con la ecuación patrimonial arriba, menú a la
 * izquierda, contenido en el centro y asistente a la derecha cuando se pide.
 *
 * `data-lenis-prevent` en la raíz es obligatorio: sin él, el desplazamiento con
 * la rueda muere dentro del contenido (ver CLAUDE.md, "Layout gotcha").
 */
import { useCallback, useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { MotionConfig } from 'motion/react';
import { useLanguage } from '@/context/LanguageContext';
import {
  WorkspaceProvider,
  useWorkspace,
} from '@/context/WorkspaceContext';
import { ToastProvider } from '@/design-system/components/Toast';
import { CommandPalette } from '@/components/workspace/CommandPalette';
import { IntakeModal } from '@/components/workspace/intake/IntakeModal';
import { ChatSidebar } from '@/components/workspace/ChatSidebar';
import { EliteHeader } from '@/components/workspace/EliteHeader';
import { SideNav } from '@/components/workspace/shell/SideNav';
import { WindowBridge } from '@/components/system/WindowBridge';
import { exportConversationPDF } from '@/lib/export/pdf-export';
import {
  inferTitle,
  listConversations,
} from '@/lib/storage/conversation-history';

// ─── Intake Modal loader (only mount when open) ──────────────────────────────

function IntakeModalLoader() {
  const { intakeModalOpen } = useWorkspace();
  if (!intakeModalOpen) return null;
  return <IntakeModal />;
}

// ─── Shell ───────────────────────────────────────────────────────────────────

function WorkspaceShell({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const { language } = useLanguage();
  const {
    activeCase,
    setActiveCase,
    startNewConsultation,
  } = useWorkspace();

  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const closeMenu = useCallback(() => setMenuOpen(false), []);

  // Global Cmd+K / Ctrl+K to open the command palette.
  // Runs at the shell level so it works regardless of which page/area is active.
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  // PDF export + command-palette actions (ported from previous shell)
  const handleExportPDF = useCallback(() => {
    if (!activeCase) return;
    const conversations = listConversations();
    const conv = conversations.find((c) => c.id === activeCase);
    if (!conv || conv.messages.length <= 1) return;

    const useCaseLabelsForExport: Record<string, string> = {
      'dian-defense': language === 'es' ? 'Defensa DIAN' : 'DIAN Defense',
      'tax-refund': language === 'es' ? 'Devolucion de Saldos' : 'Tax Refund',
      'due-diligence': 'Due Diligence',
      'financial-intelligence':
        language === 'es' ? 'Inteligencia Financiera' : 'Financial Intelligence',
    };

    exportConversationPDF({
      title: inferTitle(conv.messages),
      useCase: useCaseLabelsForExport[conv.useCase] ?? conv.useCase,
      messages: conv.messages,
      language,
    });
  }, [activeCase, language]);

  const handleCommandAction = useCallback(
    (actionId: string) => {
      if (actionId === 'open-intake') {
        router.push('/workspace/intake');
      } else if (actionId === 'open-comando') {
        router.push('/workspace/comando');
      } else if (actionId === 'new-consultation') {
        startNewConsultation();
      } else if (actionId === 'export-pdf') {
        handleExportPDF();
      } else if (actionId === 'clear-chat') {
        setActiveCase(null);
      } else if (actionId === 'dian-defense') {
        startNewConsultation('dian-defense');
      } else if (actionId === 'tax-refund') {
        startNewConsultation('tax-refund');
      } else if (actionId === 'due-diligence') {
        startNewConsultation('due-diligence');
      } else if (actionId === 'financial-intel') {
        startNewConsultation('financial-intelligence');
      } else if (actionId.startsWith('recent-')) {
        const conversationId = actionId.replace('recent-', '');
        setActiveCase(conversationId);
      }
    },
    [startNewConsultation, setActiveCase, handleExportPDF, router],
  );

  return (
    <div
      data-lenis-prevent
      className="relative flex h-screen w-full flex-col overflow-hidden bg-n-0 text-n-900"
    >
      {/* Skip-to-content link — visible on focus, compliant with WCAG 2.1 */}
      <a
        href="#main-content"
        className={[
          'sr-only focus:not-sr-only',
          'focus:absolute focus:top-3 focus:left-3 focus:z-[100]',
          'focus:px-4 focus:py-2 focus:rounded-md',
          'focus:bg-n-50 focus:text-n-900',
          'focus:border focus:border-gold-500 focus:shadow-e3',
          'focus:outline-none focus:ring-2 focus:ring-gold-500',
        ].join(' ')}
      >
        {language === 'es' ? 'Saltar al contenido principal' : 'Skip to main content'}
      </a>

      <EliteHeader menuOpen={menuOpen} onToggleMenu={() => setMenuOpen((v) => !v)} />

      <div className="flex min-h-0 flex-1">
        <SideNav
          open={menuOpen}
          onClose={closeMenu}
          onSearch={() => setCommandPaletteOpen(true)}
          onAsk={() => setAssistantOpen(true)}
        />
        <main
          id="main-content"
          role="main"
          tabIndex={-1}
          aria-label={language === 'es' ? 'Contenido principal' : 'Main content'}
          className="flex-1 min-w-0 h-full overflow-y-auto styled-scrollbar relative focus:outline-none"
        >
          {children}
        </main>
        <ChatSidebar open={assistantOpen} onOpenChange={setAssistantOpen} />
      </div>

      {/* Intake Modal — opens for niif_report + other case types */}
      <IntakeModalLoader />

      {/* Command Palette — Cmd/Ctrl+K */}
      <CommandPalette
        isOpen={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        language={language}
        onAction={handleCommandAction}
      />
    </div>
  );
}

// ─── Root layout export ──────────────────────────────────────────────────────

export default function WorkspaceLayoutRoot({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <WorkspaceProvider>
      {/* Puente no destructivo: instala window.sendPrompt / window.storage y
          espeja el âncora REAL en `ancora_completo_2025`. DEBE vivir dentro de
          <WorkspaceProvider> (consume useWorkspace + useAncoraView). */}
      <WindowBridge />
      {/* Con prefers-reduced-motion, motion omite transformaciones y layout en
          todo el workspace, también donde el componente no lo consulta. */}
      <MotionConfig reducedMotion="user">
        <ToastProvider>
          <WorkspaceShell>{children}</WorkspaceShell>
        </ToastProvider>
      </MotionConfig>
    </WorkspaceProvider>
  );
}
