import Link from "next/link";
import { AiOutlineCheck } from "react-icons/ai"
import { createBucketUrl } from '@/data/storage/mediaUrl';
import Avatar from '@/ui/Avatar'
import type { AccountPreview } from '@/domain/profile'

interface MenuItemFollowProps {
  user: AccountPreview
}

const MenuItemFollow = ({ user }: MenuItemFollowProps) => {

  return (
    <>
      <Link
          href={`/profile/${user?.id}`}
          // The name is hidden on the narrow rail, where only the picture shows.
          aria-label={`${user?.name} @${user?.handle}`}
          className="tt-focus-inset flex items-center rounded-md w-full py-1.5 px-2 transition-colors hover:bg-surface-subtle"
      >
          <Avatar src={createBucketUrl(user?.image)} className="mx-auto h-[35px] w-[35px] lg:mx-0" />
          <div className="hidden min-w-0 lg:block lg:pl-2.5">
              <div className="flex items-center">
                  <p className="truncate text-[14px] font-bold text-ink">
                      {user?.name}
                  </p>
                  <span className="ml-1 inline-flex h-[15px] w-[15px] items-center justify-center rounded-full bg-tiktok-cyan">
                      <AiOutlineCheck aria-hidden="true" color="#FFFFFF" size="9"/>
                  </span>
              </div>
              <p className="truncate text-[12px] font-light text-ink-soft">
                  @{user?.handle}
              </p>
          </div>
      </Link>
    </>
  );
};

export default MenuItemFollow;
