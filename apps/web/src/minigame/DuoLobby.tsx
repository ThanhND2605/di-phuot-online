import { useEffect } from 'react';
import type { DuoInvite } from '@phuot/shared';
import { t } from '../i18n';
import { useDuo, useDuoMembers } from '../net/duo-client';
import type { SimSession } from '../ride/sim-session';
import { invitesHere } from './duo-round';
import { partnerName } from './useRhythmGame';
import { Icon } from '../ui/icons';
import './duo-lobby.css';

interface CardProps {
  invite: DuoInvite;
  onJoin(invite: DuoInvite): void;
  focusMenu(): void;
}

function InviteCard({ invite, onJoin, focusMenu }: CardProps) {
  // Lời mời có thể tự hết hạn lúc nút đang giữ tiêu điểm; trả tiêu điểm về menu để phím không lạc.
  useEffect(
    () => () => {
      if (document.activeElement === document.body) focusMenu();
    },
    [focusMenu],
  );
  const { offer, from } = invite;
  return (
    <div className="duo-card" data-testid="duo-invite">
      <p>
        <Icon name={offer.gameId === 'pound-cake' ? 'mortar' : 'shuttlecock'} size={30} />
        {t(`minigame.duo.offer.${offer.gameId}`).replace('{name}', () => partnerName(from))}
        {offer.easy && <small>{t('minigame.easy')}</small>}
      </p>
      <button type="button" className="poi-button" onClick={() => onJoin(invite)}>
        {t('minigame.duo.join')}
      </button>
    </div>
  );
}

export function DuoInvites({
  session,
  onJoin,
  focusMenu,
}: Omit<CardProps, 'invite'> & { session: SimSession }) {
  const duo = useDuo();
  // Tên trên thẻ lấy từ danh sách phòng nên phải vẽ lại khi danh sách đổi.
  useDuoMembers();
  const invites = invitesHere(duo, {
    'pound-cake': session.poundCakeMiniGamePlaceId,
    shuttlecock: session.shuttlecockMiniGamePlaceId,
  });
  // Vùng thông báo phải có sẵn trước khi thẻ hiện thì trình đọc màn hình mới đọc.
  return (
    <div role="status" className="duo-invites">
      {invites.map((invite) => (
        <InviteCard key={invite.roundId} {...{ invite, onJoin, focusMenu }} />
      ))}
    </div>
  );
}

/** Chỉ vẽ lời chờ; thời hạn và thao tác huỷ vẫn do ván chơi quyết định. */
export function DuoWaiting({ message }: { message: string }) {
  return (
    <p role="status" className="minigame-notice minigame-waiting">
      <Icon name="hourglass" size={44} />
      <span>{message}</span>
    </p>
  );
}
