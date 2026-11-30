'use client';

import { ArrowLeftRight, FileText, Grid3x3, Ruler, Scissors, SlidersHorizontal, Wand2 } from 'lucide-react';

import { useI18n } from '@/providers/I18nProvider';
import {
    CUT_COLORS,
    PAGE_PRESETS,
    PAGE_PRESET_ARTBOARD,
    PAGE_PRESET_CUSTOM,
    convertUnit,
    type CutDraw,
    type CutShape,
    type CutStyle,
    type SheetBackground,
    type StickerOrder,
    type StickerSheetSettings,
    type StickerUnit,
} from '../domain/stickerSheetTypes';
import { NumberField, Section, SelectField, Toggle } from './stickerSheetFields';

type Props = {
    settings: StickerSheetSettings;
    stickerCount: number;
    artboard: { width: number; height: number };
    onChange: (patch: Partial<StickerSheetSettings>) => void;
    onAutoBiggest: () => void;
    onAutoMost: () => void;
};

const MM_PER_INCH = 25.4;
const round = (value: number, digits: number) => Math.round(value * 10 ** digits) / 10 ** digits;

export default function StickerSheetControls({ settings, stickerCount, artboard, onChange, onAutoBiggest, onAutoMost }: Props) {
    const { t } = useI18n();
    const s = settings;
    const metric = s.unit === 'mm';
    const pageUnit = metric ? 'mm' : 'in';
    const lengthStep = s.unit === 'px' ? 1 : metric ? 0.5 : 0.0625;
    const marks = s.cutLines && s.cutDraw === 'marks' && s.cutShape !== 'contour';
    const toPage = (inches: number) => (metric ? round(inches * MM_PER_INCH, 1) : round(inches, 3));
    const fromPage = (value: number) => (metric ? value / MM_PER_INCH : value);

    const applyPreset = (id: string) => {
        if (id === PAGE_PRESET_ARTBOARD) {
            onChange({ pagePreset: id, pageWidthIn: artboard.width / s.ppi, pageHeightIn: artboard.height / s.ppi });
            return;
        }
        const preset = PAGE_PRESETS.find((item) => item.id === id);
        onChange(preset ? { pagePreset: id, pageWidthIn: preset.w, pageHeightIn: preset.h } : { pagePreset: PAGE_PRESET_CUSTOM });
    };

    const changePpi = (ppi: number) => {
        // "Current artboard" means one canvas pixel per page pixel, so the inches follow the PPI.
        const followsArtboard = s.pagePreset === PAGE_PRESET_ARTBOARD && ppi > 0;
        onChange(followsArtboard ? { ppi, pageWidthIn: artboard.width / ppi, pageHeightIn: artboard.height / ppi } : { ppi });
    };

    const changeUnit = (unit: StickerUnit) => {
        const convert = (value: number) => convertUnit(value, s.unit, unit, s.ppi);
        onChange({
            unit,
            margin: convert(s.margin),
            gap: convert(s.gap),
            cutOffset: convert(s.cutOffset),
            markLength: convert(s.markLength),
        });
    };

    return (
        <>
            <Section first icon={<FileText size={15} className="text-primary" />} title={t('stickerSheet.page')}>
                <SelectField
                    label={t('stickerSheet.size')}
                    value={s.pagePreset}
                    onChange={applyPreset}
                    options={[
                        ...PAGE_PRESETS.map((preset) => ({ value: preset.id, text: preset.name })),
                        { value: PAGE_PRESET_ARTBOARD, text: t('stickerSheet.presetArtboard') },
                        { value: PAGE_PRESET_CUSTOM, text: t('stickerSheet.presetCustom') },
                    ]}
                />
                <div className="grid grid-cols-3 gap-2">
                    <NumberField label={t('stickerSheet.width')} value={toPage(s.pageWidthIn)} min={0.5} step={metric ? 1 : 0.25} unit={pageUnit} onChange={(value) => onChange({ pagePreset: PAGE_PRESET_CUSTOM, pageWidthIn: fromPage(value) })} />
                    <NumberField label={t('stickerSheet.height')} value={toPage(s.pageHeightIn)} min={0.5} step={metric ? 1 : 0.25} unit={pageUnit} onChange={(value) => onChange({ pagePreset: PAGE_PRESET_CUSTOM, pageHeightIn: fromPage(value) })} />
                    <NumberField label={t('stickerSheet.ppi')} value={s.ppi} min={36} max={1200} step={1} onChange={changePpi} />
                </div>
                <div className="grid grid-cols-2 items-end gap-2">
                    <SelectField<SheetBackground>
                        label={t('stickerSheet.background')}
                        value={s.background}
                        onChange={(background) => onChange({ background })}
                        options={[
                            { value: 'white', text: t('stickerSheet.bgWhite') },
                            { value: 'transparent', text: t('stickerSheet.bgTransparent') },
                        ]}
                    />
                    <button
                        type="button"
                        onClick={() => onChange({ pagePreset: PAGE_PRESET_CUSTOM, pageWidthIn: s.pageHeightIn, pageHeightIn: s.pageWidthIn })}
                        className="flex items-center justify-center gap-2 rounded-lg border border-border/60 py-2 text-xs hover:bg-secondary"
                    >
                        <ArrowLeftRight size={13} /> {t('stickerSheet.swap')}
                    </button>
                </div>
            </Section>

            <Section icon={<Grid3x3 size={15} className="text-primary" />} title={t('stickerSheet.grid')}>
                <div className="grid grid-cols-3 gap-2">
                    <NumberField label={t('stickerSheet.columns')} value={s.cols} min={1} max={300} onChange={(cols) => onChange({ cols })} />
                    <NumberField label={t('stickerSheet.rows')} value={s.rows} min={1} max={300} onChange={(rows) => onChange({ rows })} />
                    <NumberField label={t('stickerSheet.copies')} value={s.copies} min={1} max={500} onChange={(copies) => onChange({ copies })} />
                </div>
                <div className="grid gap-1.5">
                    <button type="button" onClick={onAutoBiggest} className="flex items-center justify-center gap-2 rounded-lg border border-border/60 py-2 text-xs hover:bg-secondary">
                        <Wand2 size={13} /> {t('stickerSheet.autoBiggest')}
                    </button>
                    <button type="button" onClick={onAutoMost} className="flex items-center justify-center gap-2 rounded-lg border border-border/60 py-2 text-xs hover:bg-secondary">
                        <Wand2 size={13} /> {t('stickerSheet.autoMost')}
                    </button>
                </div>
            </Section>

            <Section icon={<Ruler size={15} className="text-primary" />} title={t('stickerSheet.spacing')}>
                <SelectField<StickerUnit>
                    label={t('stickerSheet.units')}
                    value={s.unit}
                    onChange={changeUnit}
                    options={[
                        { value: 'in', text: t('stickerSheet.unitIn') },
                        { value: 'mm', text: t('stickerSheet.unitMm') },
                        { value: 'px', text: t('stickerSheet.unitPx') },
                    ]}
                />
                <div className="grid grid-cols-2 gap-2">
                    <NumberField label={t('stickerSheet.margin')} value={s.margin} min={0} step={lengthStep} unit={s.unit} onChange={(margin) => onChange({ margin })} />
                    <NumberField label={t('stickerSheet.gap')} value={s.gap} min={0} step={lengthStep} unit={s.unit} onChange={(gap) => onChange({ gap })} />
                </div>
            </Section>

            <Section icon={<Scissors size={15} className="text-primary" />} title={t('stickerSheet.cut')}>
                <Toggle checked={s.cutLines} label={t('stickerSheet.cutEnable')} description={t('stickerSheet.cutEnableDesc')} onChange={(cutLines) => onChange({ cutLines })} />
                <SelectField<CutShape>
                    label={t('stickerSheet.shape')}
                    value={s.cutShape}
                    disabled={!s.cutLines}
                    onChange={(cutShape) => onChange({ cutShape })}
                    options={[
                        { value: 'grid', text: t('stickerSheet.shapeGrid') },
                        { value: 'box', text: t('stickerSheet.shapeBox') },
                        { value: 'contour', text: t('stickerSheet.shapeContour') },
                    ]}
                />
                <div className="grid grid-cols-[minmax(0,1fr)_110px] gap-2">
                    <SelectField<CutDraw>
                        label={t('stickerSheet.draw')}
                        value={s.cutShape === 'contour' ? 'lines' : s.cutDraw}
                        disabled={!s.cutLines || s.cutShape === 'contour'}
                        onChange={(cutDraw) => onChange({ cutDraw })}
                        options={[
                            { value: 'marks', text: t('stickerSheet.drawMarks') },
                            { value: 'lines', text: t('stickerSheet.drawLines') },
                        ]}
                    />
                    <NumberField label={t('stickerSheet.markLength')} value={s.markLength} min={0} step={lengthStep} unit={s.unit} disabled={!marks} onChange={(markLength) => onChange({ markLength })} />
                </div>
                <NumberField label={t('stickerSheet.cutOffset')} value={s.cutOffset} step={lengthStep} unit={s.unit} disabled={!s.cutLines} onChange={(cutOffset) => onChange({ cutOffset })} />
                <p className="text-[10px] text-muted-foreground">{t('stickerSheet.cutOffsetHint')}</p>
                <div className="grid grid-cols-3 gap-2">
                    <NumberField label={t('stickerSheet.lineWidth')} value={s.cutWidthPt} min={0.1} max={20} step={0.25} unit="pt" disabled={!s.cutLines} onChange={(cutWidthPt) => onChange({ cutWidthPt })} />
                    <SelectField
                        label={t('stickerSheet.color')}
                        value={s.cutColor}
                        disabled={!s.cutLines}
                        onChange={(cutColor) => onChange({ cutColor })}
                        options={CUT_COLORS.map((color) => ({ value: color.value, text: t(color.labelKey) }))}
                    />
                    <SelectField<CutStyle>
                        label={t('stickerSheet.style')}
                        value={marks ? 'solid' : s.cutStyle}
                        disabled={!s.cutLines || marks}
                        onChange={(cutStyle) => onChange({ cutStyle })}
                        options={[
                            { value: 'dashed', text: t('stickerSheet.styleDashed') },
                            { value: 'dotted', text: t('stickerSheet.styleDotted') },
                            { value: 'solid', text: t('stickerSheet.styleSolid') },
                        ]}
                    />
                </div>
            </Section>

            <Section icon={<SlidersHorizontal size={15} className="text-primary" />} title={t('stickerSheet.options')}>
                <Toggle checked={s.autoRotate} label={t('stickerSheet.autoRotate')} onChange={(autoRotate) => onChange({ autoRotate })} />
                <Toggle checked={s.noEnlarge} label={t('stickerSheet.noEnlarge')} description={t('stickerSheet.noEnlargeDesc')} onChange={(noEnlarge) => onChange({ noEnlarge })} />
                <Toggle checked={s.uniform} label={t('stickerSheet.uniform')} description={t('stickerSheet.uniformDesc')} disabled={stickerCount < 2} onChange={(uniform) => onChange({ uniform })} />
                <SelectField<StickerOrder>
                    label={t('stickerSheet.order')}
                    value={s.order}
                    disabled={stickerCount < 2}
                    onChange={(order) => onChange({ order })}
                    options={[
                        { value: 'cycle', text: t('stickerSheet.orderCycle') },
                        { value: 'group', text: t('stickerSheet.orderGroup') },
                    ]}
                />
            </Section>
        </>
    );
}
