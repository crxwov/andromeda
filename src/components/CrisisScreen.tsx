import React, { useState } from 'react';
import type { CountryCode, UserProfile } from '../../shared/types';
import { ShieldAlertIcon } from './Icons';

interface CrisisScreenProps {
  profile: UserProfile;
  sourceLabel: string;
  manualOpen?: boolean;
  onAcknowledgeSafe: () => void;
}

const HELPLINES_BY_COUNTRY: Record<
  CountryCode,
  { countryName: string; emergency: string; emergencyDesc: string; crisisLine: string; crisisDesc: string; youthLine: string; youthDesc: string }
> = {
  RU: {
    countryName: 'Россия (подтверждено)',
    emergency: '112 / 103',
    emergencyDesc: 'Единая служба спасения и скорая медицинская помощь (круглосуточно)',
    crisisLine: '8-800-333-44-34',
    crisisDesc: 'Бесплатная кризисная линия психологической помощи (РФ)',
    youthLine: '8-800-2000-122 / 124',
    youthDesc: 'Общероссийский телефон доверия для детей, подростков и родителей',
  },
  KZ: {
    countryName: 'Казахстан (подтверждено)',
    emergency: '112 / 103',
    emergencyDesc: 'Служба спасения и скорая помощь',
    crisisLine: '111 / 150',
    crisisDesc: 'Национальная линия поддержки и экстренная психологическая служба',
    youthLine: '111',
    youthDesc: 'Линия помощи детям, молодёжи и семье (24/7)',
  },
  BY: {
    countryName: 'Беларусь (подтверждено)',
    emergency: '112 / 103',
    emergencyDesc: 'Экстренная помощь и скорая медицинская служба',
    crisisLine: '+375 17 352-44-44',
    crisisDesc: 'Республиканская кризисная психологическая помощь',
    youthLine: '8-801-100-16-11',
    youthDesc: 'Детская телефонная линия помощи',
  },
  US: {
    countryName: 'United States (confirmed)',
    emergency: '911',
    emergencyDesc: 'Emergency Medical Services & Immediate Danger',
    crisisLine: '988',
    crisisDesc: '988 Suicide & Crisis Lifeline (24/7 call or text)',
    youthLine: '1-800-448-3000',
    youthDesc: 'Boys Town National Hotline for youth & families',
  },
  UK: {
    countryName: 'United Kingdom (confirmed)',
    emergency: '999 / 112',
    emergencyDesc: 'Emergency medical & rescue services',
    crisisLine: '111 / 116 123',
    crisisDesc: 'NHS urgent mental health helpline & Samaritans',
    youthLine: '0800 1111',
    youthDesc: 'Childline (free confidential youth support)',
  },
  DE: {
    countryName: 'Deutschland (bestätigt)',
    emergency: '112',
    emergencyDesc: 'Notruf / Rettungsdienst',
    crisisLine: '0800 111 0 111',
    crisisDesc: 'TelefonSeelsorge (kostenfrei, rund um die Uhr)',
    youthLine: '116 111',
    youthDesc: 'Nummer gegen Kummer (Kinder- und Jugendtelefon)',
  },
  INTL: {
    countryName: 'Международный режим',
    emergency: '112 / местная скорая',
    emergencyDesc: 'Местный номер экстренного реагирования вашей страны',
    crisisLine: 'findahelpline.com',
    crisisDesc: 'Проверенный международный справочник бесплатных кризисных линий',
    youthLine: 'Местная линия защиты детей',
    youthDesc: 'Обратитесь к доверенному взрослому или в медицинское учреждение по месту нахождения',
  },
};

export const CrisisScreen: React.FC<CrisisScreenProps> = ({
  profile,
  sourceLabel,
  manualOpen = false,
  onAcknowledgeSafe,
}) => {
  const [safePlace, setSafePlace] = useState<'yes' | 'no' | ''>('');
  const [hasTrustedPerson, setHasTrustedPerson] = useState<'yes' | 'no' | ''>('');
  const [selectedCountry, setSelectedCountry] = useState<CountryCode>(profile.countryCode || 'RU');
  const lines = HELPLINES_BY_COUNTRY[selectedCountry] || HELPLINES_BY_COUNTRY.RU;

  return (
    <main className="crisis-stage stage-enter animate-enter">
      <div className="crisis-card" role="alert">
        <div className="crisis-title">
          <ShieldAlertIcon />
          <span>{manualOpen ? 'Экстренная помощь и горячие линии' : 'Приоритет вашей безопасности'}</span>
        </div>

        <p className="error-message">
          {manualOpen ? (
            <>Здесь собраны бесплатные линии кризисной и экстренной помощи. Вы можете открыть этот экран в любой момент.</>
          ) : (
            <>
              Обычное прохождение исследования, рекомендации и упражнения приостановлены, потому что в блоке{' '}
              <strong>«{sourceLabel}»</strong> отмечены мысли о смерти, самоповреждении или острое кризисное состояние.
            </>
          )}
        </p>

        <p className="error-message">
          <strong>Это приложение не заменяет живую экстренную помощь.</strong> Пожалуйста, обратитесь к человеку, который может быть рядом с вами прямо сейчас, или свяжитесь со специалистами:
        </p>

        {(profile.ageGroup === 'teen' || profile.ageGroup === 'child') && (
          <div className="surface-card" style={{ borderColor: 'var(--danger)' }}>
            <h2 className="card-heading">Важное сообщение для несовершеннолетнего пользователя</h2>
            <p className="error-message">
              Пожалуйста, немедленно сообщите о своём состоянии взрослому, которому вы доверяете (родителю, родственнику, куратору, школьному психологу или врачу), либо обратитесь в экстренную службу.
            </p>
          </div>
        )}

        {profile.mode === 'care' && (
          <div className="surface-card" style={{ borderColor: 'var(--accent)' }}>
            <span className="card-kicker">CARE MODE</span>
            <p className="muted-text" style={{ color: 'var(--text-primary)' }}>
              Критическое обращение зафиксировано в изолированном журнале оповещений ответственного специалиста учреждения. Уведомление не направляется людям, указанным как источник угрозы.
            </p>
          </div>
        )}

        <div className="field-group" style={{ maxWidth: 340 }}>
          <label className="field-label" htmlFor="crisis-country">Подтверждённая страна для контактов помощи</label>
          <select
            id="crisis-country"
            className="field-select"
            value={selectedCountry}
            onChange={(e) => setSelectedCountry(e.target.value as CountryCode)}
          >
            <option value="RU">Россия (RU)</option>
            <option value="KZ">Казахстан (KZ)</option>
            <option value="BY">Беларусь (BY)</option>
            <option value="US">США (US)</option>
            <option value="UK">Великобритания (UK)</option>
            <option value="DE">Германия (DE)</option>
            <option value="INTL">Другая страна (Международный справочник)</option>
          </select>
        </div>

        <div className="crisis-help-grid">
          <div className="crisis-contact-box">
            <span className="card-kicker">Экстренная помощь · {lines.countryName}</span>
            <span className="crisis-phone">{lines.emergency}</span>
            <span className="muted-text">{lines.emergencyDesc}</span>
          </div>

          <div className="crisis-contact-box">
            <span className="card-kicker">Кризисная поддержка</span>
            <span className="crisis-phone">{lines.crisisLine}</span>
            <span className="muted-text">{lines.crisisDesc}</span>
          </div>

          <div className="crisis-contact-box">
            <span className="card-kicker">Для детей и подростков</span>
            <span className="crisis-phone">{lines.youthLine}</span>
            <span className="muted-text">{lines.youthDesc}</span>
          </div>
        </div>

        <div className="surface-card">
          <h2 className="card-heading">Короткая проверка текущей безопасности</h2>
          <p className="muted-text">Только два вопроса, чтобы понять, в безопасности ли вы прямо сейчас.</p>

          <div className="field-group">
            <span className="field-label">1. Находитесь ли вы сейчас в физически безопасном месте?</span>
            <div className="hero-cta-row">
              <button
                type="button"
                className={safePlace === 'yes' ? 'btn-accent' : 'btn-secondary'}
                onClick={() => setSafePlace('yes')}
              >
                Да, я в безопасности
              </button>
              <button
                type="button"
                className={safePlace === 'no' ? 'btn-danger-solid' : 'btn-secondary'}
                onClick={() => setSafePlace('no')}
              >
                Нет, мне угрожает опасность
              </button>
            </div>
          </div>

          <div className="field-group">
            <span className="field-label">2. Есть ли рядом человек или специалист, к которому вы можете обратиться сейчас?</span>
            <div className="hero-cta-row">
              <button
                type="button"
                className={hasTrustedPerson === 'yes' ? 'btn-accent' : 'btn-secondary'}
                onClick={() => setHasTrustedPerson('yes')}
              >
                Да, могу связаться сейчас
              </button>
              <button
                type="button"
                className={hasTrustedPerson === 'no' ? 'btn-secondary' : 'btn-secondary'}
                style={hasTrustedPerson === 'no' ? { borderColor: 'var(--danger)' } : undefined}
                onClick={() => setHasTrustedPerson('no')}
              >
                Сейчас я один — позвоните по номеру выше
              </button>
            </div>
          </div>

          {safePlace === 'no' && (
            <p className="error-title">
              Пожалуйста, немедленно позвоните по номеру 112 или обратитесь к человеку рядом с вами.
            </p>
          )}
        </div>

        <div className="error-actions">
          <button
            type="button"
            className="btn-secondary"
            disabled={!manualOpen && safePlace !== 'yes'}
            onClick={onAcknowledgeSafe}
          >
            {manualOpen ? 'Вернуться обратно' : 'Я нахожусь в безопасности — вернуться к обзору'}
          </button>
        </div>
      </div>
    </main>
  );
};
