'use client';

import type { ReactNode } from 'react';

const parse = (value: string, fallback: number) => {
    const parsed = Number.parseFloat(value);
    return Number.isFinite(parsed) ? parsed : fallback;
};

export function NumberField({
    label,
    value,
    min,
    max,
    step = 1,
    unit,
    disabled,
    onChange,
}: {
    label: string;
    value: number;
    min?: number;
    max?: number;
    step?: number;
    unit?: string;
    disabled?: boolean;
    onChange: (value: number) => void;
}) {
    return (
        <label className={`space-y-1 text-xs text-muted-foreground ${disabled ? 'opacity-45' : ''}`}>
            <span>{label}</span>
            <span className="flex items-center rounded-lg border border-border/70 bg-background/70 focus-within:border-primary/60">
                <input
                    type="number"
                    value={Number.isFinite(value) ? value : ''}
                    min={min}
                    max={max}
                    step={step}
                    disabled={disabled}
                    onChange={(event) => onChange(parse(event.target.value, value))}
                    className="min-w-0 flex-1 bg-transparent px-2.5 py-2 text-sm text-foreground outline-none"
                />
                {unit && <span className="pr-2.5 text-[10px] uppercase tracking-wide">{unit}</span>}
            </span>
        </label>
    );
}

export function SelectField<T extends string>({
    label,
    value,
    options,
    disabled,
    onChange,
}: {
    label: string;
    value: T;
    options: Array<{ value: T; text: string }>;
    disabled?: boolean;
    onChange: (value: T) => void;
}) {
    return (
        <label className={`block space-y-1 text-xs text-muted-foreground ${disabled ? 'opacity-45' : ''}`}>
            <span>{label}</span>
            <select
                value={value}
                disabled={disabled}
                onChange={(event) => onChange(event.target.value as T)}
                className="w-full rounded-lg border border-border/70 bg-background/70 px-2.5 py-2 text-sm text-foreground outline-none focus:border-primary/60"
            >
                {options.map((option) => <option key={option.value} value={option.value}>{option.text}</option>)}
            </select>
        </label>
    );
}

export function Toggle({
    checked,
    label,
    description,
    disabled,
    onChange,
}: {
    checked: boolean;
    label: string;
    description?: string;
    disabled?: boolean;
    onChange: (checked: boolean) => void;
}) {
    return (
        <label className={`flex cursor-pointer items-center justify-between gap-3 rounded-lg border border-border/60 bg-background/45 px-3 py-2 ${disabled ? 'opacity-45' : ''}`}>
            <span>
                <span className="block text-xs font-medium text-foreground">{label}</span>
                {description && <span className="block text-[10px] text-muted-foreground">{description}</span>}
            </span>
            <input
                type="checkbox"
                checked={checked}
                disabled={disabled}
                onChange={(event) => onChange(event.target.checked)}
                className="h-4 w-4 accent-primary"
            />
        </label>
    );
}

export function Section({ icon, title, first, children }: { icon: ReactNode; title: string; first?: boolean; children: ReactNode }) {
    return (
        <section className={`space-y-3 ${first ? '' : 'mt-5 border-t border-border/60 pt-4'}`}>
            <div className="flex items-center gap-2 text-sm font-semibold">{icon} {title}</div>
            {children}
        </section>
    );
}
