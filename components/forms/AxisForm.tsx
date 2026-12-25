import React from 'react';
import { Gauge, Link as LinkIcon, Disc, Ruler } from 'lucide-react';
import { UnitInput, InputGroup, Select, SectionHeader } from '../Common';
import { CamTable, NodeParameters } from '../../types';
import { useI18n } from '../../i18n/I18nContext';

export const AxisForm = ({
  params,
  onUpdate,
  availableMasters,
  camTables
}: {
  params: NodeParameters;
  onUpdate: (p: Record<string, unknown>) => void;
  availableMasters: string[];
  camTables: CamTable[];
}) => {
  const { t } = useI18n();
  const [localName, setLocalName] = React.useState(params.axisName || '');

  React.useEffect(() => {
    setLocalName(params.axisName || '');
  }, [params.axisName]);

  const handleChange = (key: string, value: string | number) => {
    onUpdate({ [key]: value });
  };

  const handleNameBlur = () => {
    if (localName.trim() !== '' && localName !== params.axisName) {
      handleChange('axisName', localName.trim());
    } else {
      setLocalName(params.axisName || '');
    }
  };

  const isMasterFollower = params.profileType === 'Master/Follower' || params.profileType === 'Camming';
  const isLinear = params.axisUsage === 'Linear';

  const masterOptions = ['Virtual Master', ...availableMasters];
  const camOptions = camTables.map((c) => c.name);

  return (
    <div className="space-y-6">
      <div className="p-3 bg-sky-50 dark:bg-sky-950/40 border border-sky-200 dark:border-sky-800 rounded-md text-xs text-sky-900 dark:text-sky-200 flex items-start">
        <div className="mr-2 mt-0.5 shrink-0">
          <Gauge size={14} />
        </div>
        <p>{t('axis.hint')}</p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-x-10 gap-y-6">
        <div className="space-y-1.5">
          <SectionHeader title={t('axis.basicDefinition')} />
          <InputGroup label={t('axis.axisName')}>
            <input
              type="text"
              className="w-full text-xs border border-slate-300 dark:border-slate-600 rounded-sm px-2 h-7 bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 focus:border-sky-500 outline-none"
              value={localName}
              onChange={(e) => setLocalName(e.target.value)}
              onBlur={handleNameBlur}
              onKeyDown={(e) => e.key === 'Enter' && handleNameBlur()}
            />
          </InputGroup>
          <InputGroup label={t('axis.loadType')}>
            <div className="flex w-full gap-2">
              <button
                type="button"
                onClick={() => handleChange('axisUsage', 'Rotary')}
                className={`flex-1 flex items-center justify-center space-x-1.5 min-h-[30px] px-2 py-1 border rounded transition-colors whitespace-nowrap text-xs ${
                  params.axisUsage !== 'Linear'
                    ? 'bg-sky-100 dark:bg-sky-900/60 border-sky-500 text-sky-900 dark:text-sky-100 font-bold shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Disc size={13} /> <span>{t('axis.rotary')}</span>
              </button>
              <button
                type="button"
                onClick={() => handleChange('axisUsage', 'Linear')}
                className={`flex-1 flex items-center justify-center space-x-1.5 min-h-[30px] px-2 py-1 border rounded transition-colors whitespace-nowrap text-xs ${
                  params.axisUsage === 'Linear'
                    ? 'bg-sky-100 dark:bg-sky-900/60 border-sky-500 text-sky-900 dark:text-sky-100 font-bold shadow-xs'
                    : 'bg-slate-50 dark:bg-slate-800 border-slate-300 dark:border-slate-600 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700'
                }`}
              >
                <Ruler size={13} /> <span>{t('axis.linear')}</span>
              </button>
            </div>
          </InputGroup>
          <InputGroup label={t('axis.controlMode')}>
            <Select
              value={params.profileType}
              options={['Time Based', 'Master/Follower', 'Camming']}
              onChange={(e) => handleChange('profileType', e.target.value)}
            />
          </InputGroup>

          <div className="pt-4">
            <SectionHeader title={t('axis.scalingCycle')} />
            <InputGroup label={t('axis.feedConstant')}>
              <UnitInput
                type={isLinear ? 'length' : 'angle'}
                value={params.feedConstant || (isLinear ? 10 : 360)}
                onChange={(val) => handleChange('feedConstant', val)}
              />
            </InputGroup>
            {!isLinear && (
              <>
                <InputGroup label={t('axis.cycleMin')}>
                  <UnitInput
                    type="angle"
                    value={params.cycleMin || 0}
                    onChange={(val) => handleChange('cycleMin', val)}
                  />
                </InputGroup>
                <InputGroup label={t('axis.cycleMax')}>
                  <UnitInput
                    type="angle"
                    value={params.cycleMax || 360}
                    onChange={(val) => handleChange('cycleMax', val)}
                  />
                </InputGroup>
              </>
            )}
          </div>

          <div className="pt-4">
            <SectionHeader title={t('axis.environment')} />
            <InputGroup label={t('axis.ambientTemp')}>
              <UnitInput
                type="temperature"
                value={params.ambientTemp ?? 40}
                onChange={(val) => handleChange('ambientTemp', val)}
              />
            </InputGroup>
            <InputGroup label={t('axis.altitude')}>
              <div className="flex w-full items-center space-x-1">
                <input
                  type="number"
                  min={0}
                  max={5000}
                  step={100}
                  className="flex-1 h-7 border border-slate-300 dark:border-slate-600 rounded-sm px-2 text-right text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 tabular-nums"
                  value={params.altitude ?? 1000}
                  onChange={(e) => handleChange('altitude', Number(e.target.value) || 0)}
                />
                <span className="h-7 px-2 flex items-center bg-slate-100 dark:bg-slate-800 border border-slate-300 dark:border-slate-600 rounded-sm text-[11px] text-slate-600 dark:text-slate-300 shrink-0">
                  m
                </span>
              </div>
            </InputGroup>
            <InputGroup label={t('axis.supplyVoltage')}>
              <Select
                value={String(params.supplyVoltage ?? '')}
                options={['', '230', '400', '480']}
                onChange={(e) => {
                  const v = e.target.value;
                  onUpdate(v ? { supplyVoltage: Number(v), nominalBusVoltage: Math.round(Number(v) * 1.35) } : { supplyVoltage: '' });
                }}
              />
            </InputGroup>
          </div>
        </div>

        <div className="space-y-1.5">
          <SectionHeader
            title={t('axis.synchronization')}
            rightContent={isMasterFollower && <LinkIcon size={12} className="text-sky-600" />}
          />
          <div className={!isMasterFollower ? 'opacity-40 pointer-events-none' : ''}>
            <InputGroup label={t('axis.masterAxis')}>
              <Select
                value={params.masterAxis || 'Virtual Master'}
                options={masterOptions}
                onChange={(e) => handleChange('masterAxis', e.target.value)}
              />
            </InputGroup>

            {params.profileType === 'Master/Follower' && (
              <InputGroup label={t('axis.gearRatio')}>
                <div className="flex items-center space-x-2">
                  <input
                    type="number"
                    className="w-full h-7 border border-slate-300 dark:border-slate-600 rounded-sm px-2 text-right text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 tabular-nums"
                    value={params.gearRatioNum || 1}
                    onChange={(e) => handleChange('gearRatioNum', e.target.value)}
                  />
                  <span>:</span>
                  <input
                    type="number"
                    className="w-full h-7 border border-slate-300 dark:border-slate-600 rounded-sm px-2 text-right text-xs bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 tabular-nums"
                    value={params.gearRatioDen || 1}
                    onChange={(e) => handleChange('gearRatioDen', e.target.value)}
                  />
                </div>
              </InputGroup>
            )}

            {params.profileType === 'Camming' && (
              <InputGroup label={t('axis.camTable')}>
                <Select
                  value={params.camTableName || params.camTableId || (camOptions[0] ?? '')}
                  options={camOptions}
                  onChange={(e) => {
                    onUpdate({ camTableName: e.target.value, camTableId: e.target.value });
                  }}
                />
              </InputGroup>
            )}
          </div>
        </div>
      </div>

      <div className="p-3 bg-slate-50 dark:bg-slate-800/60 border border-slate-200 dark:border-slate-700 rounded-md text-[11px] text-slate-600 dark:text-slate-300 italic">
        <strong>Note:</strong> The <strong>Feed Constant</strong> defines the distance traveled by the
        load per one revolution of the output shaft. In "Master/Follower" mode, the Gear Ratio here
        refers to the software synchronization ratio.
      </div>
    </div>
  );
};
