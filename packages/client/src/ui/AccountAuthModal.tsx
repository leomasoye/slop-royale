import { useState, type FormEvent } from 'react';
import {
  DEFAULT_AVATAR_ID,
  getAllCharacters,
  getAllSkins,
  validateDisplayName,
  validateEmail,
  validatePassword,
  validateUsername,
} from '@slop-royale/shared';
import { audioEngine } from '../audio/AudioEngine';
import { useProfile } from '../context/ProfileContext';
import { CardPortrait } from './CardPortrait';
import { useRewardFeedback } from './RewardFeedbackProvider';

export type AccountModalMode = 'bind' | 'login' | 'edit';

interface AccountAuthModalProps {
  initialMode: AccountModalMode;
  onClose: () => void;
}

export function AccountAuthModal({ initialMode, onClose }: AccountAuthModalProps) {
  const { profile, ownedSkinIds, bindGuest, login, updateProfileInfo } = useProfile();
  const { triggerCelebrationBurst } = useRewardFeedback();
  const [mode, setMode] = useState<AccountModalMode>(initialMode);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Form fields for bind / register
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');

  // Form fields for login
  const [loginIdentifier, setLoginIdentifier] = useState('');
  const [loginPassword, setLoginPassword] = useState('');

  // Form fields for edit profile
  const [displayName, setDisplayName] = useState(profile?.displayName ?? '');
  const [avatarId, setAvatarId] = useState(profile?.avatarId ?? DEFAULT_AVATAR_ID);

  const allCharacters = getAllCharacters();
  const ownedSkins = getAllSkins().filter((s) => ownedSkinIds.includes(s.id));

  const handleSubmitBind = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const userCheck = validateUsername(username);
    if (!userCheck.ok) {
      audioEngine.playUiError();
      setError(userCheck.error);
      return;
    }
    const emailCheck = validateEmail(email);
    if (!emailCheck.ok) {
      audioEngine.playUiError();
      setError(emailCheck.error);
      return;
    }
    const pwCheck = validatePassword(password);
    if (!pwCheck.ok) {
      audioEngine.playUiError();
      setError(pwCheck.error);
      return;
    }
    if (password !== confirmPassword) {
      audioEngine.playUiError();
      setError('Les deux mots de passe ne correspondent pas.');
      return;
    }

    setSubmitting(true);
    try {
      await bindGuest({
        username: userCheck.value.raw,
        password,
        email: emailCheck.value.raw ?? undefined,
      });
      audioEngine.playUiConfirm();
      triggerCelebrationBurst(undefined, undefined, 'gold');
      onClose();
    } catch (err) {
      audioEngine.playUiError();
      setError(err instanceof Error ? err.message : 'Erreur lors de la liaison.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitLogin = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!loginIdentifier.trim() || !loginPassword) {
      audioEngine.playUiError();
      setError('Saisis ton identifiant et ton mot de passe.');
      return;
    }

    setSubmitting(true);
    try {
      await login({
        identifier: loginIdentifier.trim(),
        password: loginPassword,
      });
      audioEngine.playUiConfirm();
      triggerCelebrationBurst(undefined, undefined, 'cyan');
      onClose();
    } catch (err) {
      audioEngine.playUiError();
      setError(err instanceof Error ? err.message : 'Connexion impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitEdit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);

    const dnCheck = validateDisplayName(displayName);
    if (!dnCheck.ok) {
      audioEngine.playUiError();
      setError(dnCheck.error);
      return;
    }

    setSubmitting(true);
    try {
      await updateProfileInfo({
        displayName: dnCheck.value,
        avatarId,
      });
      audioEngine.playUiConfirm();
      onClose();
    } catch (err) {
      audioEngine.playUiError();
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#030712]/80 backdrop-blur-sm hex-backdrop-in"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-sm royal-wood-panel rounded-2xl p-4 space-y-3.5 hex-modal-in max-h-[calc(var(--app-height,100svh)-24px)] overflow-y-auto">
        <div className="flex items-center justify-between gap-2">
          <h3 className="font-royal font-black text-base uppercase tracking-wider text-[#FAF0D7]">
            {mode === 'bind'
              ? profile?.isGuest
                ? 'Sécuriser mon Compte'
                : 'Créer un Compte'
              : mode === 'login'
                ? 'Connexion Royale'
                : 'Modifier le Profil'}
          </h3>
          <button
            type="button"
            onClick={() => {
              audioEngine.playUiClose();
              onClose();
            }}
            aria-label="Fermer"
            className="w-7 h-7 rounded-lg royal-stone-bar font-bold text-sm text-[#A09B8C] hover:text-[#FAF0D7] cursor-pointer"
          >
            ×
          </button>
        </div>

        {mode !== 'edit' && (
          <div className="grid grid-cols-2 gap-1.5">
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode('bind');
              }}
              className={[
                'py-2 px-2 rounded-lg font-royal font-black text-[11px] uppercase cursor-pointer',
                mode === 'bind' ? 'royal-gold-btn' : 'royal-stone-bar text-[#A09B8C]',
              ].join(' ')}
            >
              {profile?.isGuest ? 'Lier mon compte' : 'Inscription'}
            </button>
            <button
              type="button"
              onClick={() => {
                setError(null);
                setMode('login');
              }}
              className={[
                'py-2 px-2 rounded-lg font-royal font-black text-[11px] uppercase cursor-pointer',
                mode === 'login' ? 'royal-blue-btn' : 'royal-stone-bar text-[#A09B8C]',
              ].join(' ')}
            >
              Se connecter
            </button>
          </div>
        )}

        {error && (
          <div className="royal-crimson-banner rounded-xl px-3 py-2 text-xs font-semibold text-[#FFE4E6]">
            {error}
          </div>
        )}

        {mode === 'bind' && (
          <form onSubmit={handleSubmitBind} className="space-y-3">
            <p className="text-xs text-[#A09B8C] leading-snug">
              {profile?.isGuest
                ? 'Conserve ton profil actuel, tes decks et ta future progression sur tous tes appareils.'
                : 'Crée un identifiant unique pour sauvegarder tes decks et ton profil dans le cloud.'}
            </p>

            <div className="space-y-1">
              <label className="block font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                Identifiant unique
              </label>
              <input
                type="text"
                autoComplete="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Ex: Sire_Tagi"
                maxLength={20}
                className="w-full rounded-xl bg-[#050B16] border border-[#785A28] px-3 py-2 text-sm text-[#F0E6D2] placeholder:text-[#64748B] focus:outline-none focus:border-[#0AC8B9]"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                E-mail (optionnel)
              </label>
              <input
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="commandant@exemple.fr"
                maxLength={120}
                className="w-full rounded-xl bg-[#050B16] border border-[#785A28] px-3 py-2 text-sm text-[#F0E6D2] placeholder:text-[#64748B] focus:outline-none focus:border-[#0AC8B9]"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                Mot de passe (8 caractères min.)
              </label>
              <input
                type="password"
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                maxLength={128}
                className="w-full rounded-xl bg-[#050B16] border border-[#785A28] px-3 py-2 text-sm text-[#F0E6D2] placeholder:text-[#64748B] focus:outline-none focus:border-[#0AC8B9]"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                Confirmer le mot de passe
              </label>
              <input
                type="password"
                autoComplete="new-password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                placeholder="••••••••"
                maxLength={128}
                className="w-full rounded-xl bg-[#050B16] border border-[#785A28] px-3 py-2 text-sm text-[#F0E6D2] placeholder:text-[#64748B] focus:outline-none focus:border-[#0AC8B9]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl royal-gold-btn font-royal font-black text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Sauvegarde…' : 'Sauvegarder mon Compte'}
            </button>
          </form>
        )}

        {mode === 'login' && (
          <form onSubmit={handleSubmitLogin} className="space-y-3">
            <p className="text-xs text-[#A09B8C] leading-snug">
              Connecte-toi avec ton identifiant ou ton e-mail pour restaurer ton profil et tes 3 decks.
            </p>

            <div className="space-y-1">
              <label className="block font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                Identifiant ou e-mail
              </label>
              <input
                type="text"
                autoComplete="username"
                value={loginIdentifier}
                onChange={(e) => setLoginIdentifier(e.target.value)}
                placeholder="Sire_Tagi"
                className="w-full rounded-xl bg-[#050B16] border border-[#785A28] px-3 py-2 text-sm text-[#F0E6D2] placeholder:text-[#64748B] focus:outline-none focus:border-[#0AC8B9]"
              />
            </div>

            <div className="space-y-1">
              <label className="block font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                Mot de passe
              </label>
              <input
                type="password"
                autoComplete="current-password"
                value={loginPassword}
                onChange={(e) => setLoginPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full rounded-xl bg-[#050B16] border border-[#785A28] px-3 py-2 text-sm text-[#F0E6D2] placeholder:text-[#64748B] focus:outline-none focus:border-[#0AC8B9]"
              />
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl royal-blue-btn font-royal font-black text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Connexion…' : 'Entrer dans la Cour'}
            </button>
          </form>
        )}

        {mode === 'edit' && (
          <form onSubmit={handleSubmitEdit} className="space-y-3">
            <div className="space-y-1">
              <label className="block font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                Pseudo affiché
              </label>
              <input
                type="text"
                value={displayName}
                onChange={(e) => setDisplayName(e.target.value)}
                maxLength={20}
                className="w-full rounded-xl bg-[#050B16] border border-[#785A28] px-3 py-2 text-sm text-[#F0E6D2] focus:outline-none focus:border-[#0AC8B9]"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block font-royal font-bold text-[10px] uppercase tracking-wider text-[#C8AA6E]">
                Blason du Champion
              </label>
              <div className="grid grid-cols-4 gap-2">
                {allCharacters.map((def) => {
                  const selected = def.id === avatarId;
                  return (
                    <button
                      key={def.id}
                      type="button"
                      onClick={() => setAvatarId(def.id)}
                      className={[
                        'relative h-16 rounded-lg p-1 cursor-pointer transition',
                        selected ? 'royal-card-frame-selected' : 'royal-card-frame',
                      ].join(' ')}
                    >
                      <div className="w-full h-full rounded-sm overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                        <CardPortrait
                          cardArt={def.visuals.cardArt}
                          alt={def.name}
                          badge={def.visuals.placeholder.badge}
                          sizes="56px"
                          fallbackClassName="text-[10px]"
                        />
                      </div>
                    </button>
                  );
                })}
              </div>

              {ownedSkins.length > 0 && (
                <div className="pt-1.5 space-y-1.5">
                  <div className="font-royal font-bold text-[10px] uppercase tracking-wider text-[#0AC8B9]">
                    Apparences débloquées
                  </div>
                  <div className="grid grid-cols-4 gap-2">
                    {ownedSkins.map((skin) => {
                      const selected = skin.id === avatarId;
                      return (
                        <button
                          key={skin.id}
                          type="button"
                          onClick={() => setAvatarId(skin.id)}
                          title={skin.name}
                          className={[
                            'relative h-16 rounded-lg p-1 cursor-pointer transition overflow-hidden',
                            selected ? 'royal-card-frame-selected' : 'royal-card-frame',
                          ].join(' ')}
                        >
                          <div className="relative w-full h-full rounded-sm overflow-hidden border border-[#785A28]/70 bg-[#060D1A]">
                            <CardPortrait
                              cardArt={skin.portraitAsset}
                              alt={skin.name}
                              badge={skin.shortLabel.slice(0, 2).toUpperCase()}
                              sizes="56px"
                              fallbackClassName="text-[10px]"
                            />
                            <span className="absolute inset-x-0 bottom-0 bg-[#091428]/90 border-t border-[#C8AA6E]/50 px-0.5 py-[1px] font-royal font-bold text-[7.5px] text-[#FAF0D7] truncate text-center">
                              {skin.shortLabel}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-2.5 px-4 rounded-xl royal-gold-btn font-royal font-black text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Enregistrement…' : 'Valider le Profil'}
            </button>
          </form>
        )}
      </div>
    </div>
  );
}
