import { ChevronDown } from 'lucide-react'
import { useState } from 'react'
import type { FaqItem } from '../types/proposal.ts'

interface ObjectionFaqAccordionProps {
  items: FaqItem[]
}

export function ObjectionFaqAccordion({ items }: ObjectionFaqAccordionProps) {
  const [openIndex, setOpenIndex] = useState<number | null>(0)

  if (items.length === 0) return null

  return (
    <section
      aria-labelledby="proposal-faq-heading"
      className="flex flex-col gap-4 rounded-xl bg-[var(--surface-1)] p-6 sm:p-8"
    >
      <div className="flex flex-col gap-1">
        <h2 id="proposal-faq-heading" className="text-heading font-bold">
          Common questions
        </h2>
        <p className="text-body text-[var(--ink-secondary)]">
          Straight answers on scope changes, delivery timeline, and ongoing
          support.
        </p>
      </div>

      <div className="flex flex-col">
        {items.map((item, index) => {
          const isOpen = openIndex === index
          const panelId = `faq-panel-${index}`
          return (
            <div
              key={index}
              className="border-b border-[var(--border-row)] last:border-b-0"
            >
              <button
                type="button"
                aria-expanded={isOpen}
                aria-controls={panelId}
                onClick={() => setOpenIndex(isOpen ? null : index)}
                className="flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-4 py-4 text-left text-body font-semibold text-[var(--ink-primary)] transition-colors hover:text-[var(--color-accent-600)]"
              >
                <span>{item.question}</span>
                <ChevronDown
                  className={[
                    'h-5 w-5 shrink-0 text-[var(--ink-muted)] transition-transform',
                    isOpen ? 'rotate-180' : '',
                  ].join(' ')}
                  aria-hidden="true"
                />
              </button>
              {isOpen ? (
                <div
                  id={panelId}
                  className="pb-5 pr-8 text-body text-[var(--ink-secondary)]"
                >
                  {item.answer}
                </div>
              ) : null}
            </div>
          )
        })}
      </div>
    </section>
  )
}
