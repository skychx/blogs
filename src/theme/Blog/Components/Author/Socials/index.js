import React, {useState, useRef, useEffect} from 'react';
import clsx from 'clsx';
import Link from '@docusaurus/Link';
import {translate} from '@docusaurus/Translate';
import useBaseUrl from '@docusaurus/useBaseUrl';
import Twitter from '@theme/Icon/Socials/Twitter';
import GitHub from '@theme/Icon/Socials/GitHub';
import X from '@theme/Icon/Socials/X';
import StackOverflow from '@theme/Icon/Socials/StackOverflow';
import LinkedIn from '@theme/Icon/Socials/LinkedIn';
import DefaultSocialIcon from '@theme/Icon/Socials/Default';
import Bluesky from '@theme/Icon/Socials/Bluesky';
import Instagram from '@theme/Icon/Socials/Instagram';
import Threads from '@theme/Icon/Socials/Threads';
import Youtube from '@theme/Icon/Socials/YouTube';
import Mastodon from '@theme/Icon/Socials/Mastodon';
import Twitch from '@theme/Icon/Socials/Twitch';
import Email from '@theme/Icon/Socials/Email';
import WeChat from '@theme/Icon/Socials/WeChat';
import styles from './styles.module.css';

const SocialPlatformConfigs = {
  twitter: {Icon: Twitter, label: 'Twitter'},
  github: {Icon: GitHub, label: 'GitHub'},
  stackoverflow: {Icon: StackOverflow, label: 'Stack Overflow'},
  linkedin: {Icon: LinkedIn, label: 'LinkedIn'},
  x: {Icon: X, label: 'X'},
  bluesky: {Icon: Bluesky, label: 'Bluesky'},
  instagram: {Icon: Instagram, label: 'Instagram'},
  threads: {Icon: Threads, label: 'Threads'},
  mastodon: {Icon: Mastodon, label: 'Mastodon'},
  youtube: {Icon: Youtube, label: 'YouTube'},
  twitch: {Icon: Twitch, label: 'Twitch'},
  email: {Icon: Email, label: 'Email'},
  wechat: {
    Icon: WeChat,
    label: translate({
      id: 'theme.blog.author.social.wechat',
      message: '微信公众号',
      description: 'The label for the WeChat Official Account social icon',
    }),
  },
};

const IMAGE_URL_RE = /\.(png|jpe?g|webp|gif|svg)(\?.*)?$/i;

function getSocialPlatformConfig(platformKey) {
  return (
    SocialPlatformConfigs[platformKey] ??
    SocialPlatformConfigs[platformKey.toLowerCase()] ?? {
      Icon: DefaultSocialIcon,
      label: platformKey,
    }
  );
}

function WeChatSocialLink({link, label}) {
  const [open, setOpen] = useState(false);
  const wrapperRef = useRef(null);
  const isExternalUrl = /^https?:\/\//i.test(link);
  const localImageUrl = useBaseUrl(`/img/${link}`);
  const resolvedLink = isExternalUrl ? link : localImageUrl;

  useEffect(() => {
    if (!open) {
      return undefined;
    }
    function handleClickOutside(event) {
      if (wrapperRef.current && !wrapperRef.current.contains(event.target)) {
        setOpen(false);
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  if (!IMAGE_URL_RE.test(link)) {
    return (
      <Link className={styles.authorSocialLink} href={resolvedLink} title={label}>
        <WeChat className={clsx(styles.authorSocialIcon)} />
      </Link>
    );
  }

  return (
    <span
      ref={wrapperRef}
      className={clsx(styles.wechatWrapper, open && styles.wechatOpen)}
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}>
      <button
        type="button"
        className={clsx(styles.authorSocialLink, styles.wechatButton)}
        title={label}
        aria-label={label}
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}>
        <WeChat className={clsx(styles.authorSocialIcon)} />
      </button>
      {open && (
        <div className={styles.wechatPopover} role="tooltip">
          <img
            src={resolvedLink}
            alt={label}
            className={styles.wechatQrImage}
          />
          <div className={styles.wechatCaption}>
            {translate(
              {
                id: 'theme.blog.author.social.wechatCaption',
                message: '扫码关注{label}',
                description: 'The caption under the WeChat QR code popover',
              },
              {label},
            )}
          </div>
        </div>
      )}
    </span>
  );
}

function SocialLink({platform, link}) {
  const {Icon, label} = getSocialPlatformConfig(platform);

  if (platform.toLowerCase() === 'wechat') {
    return <WeChatSocialLink link={link} label={label} />;
  }

  return (
    <Link className={styles.authorSocialLink} href={link} title={label}>
      <Icon
        className={clsx(
          styles.authorSocialIcon,
          platform.toLowerCase() === 'x' && styles.xIcon,
        )}
      />
    </Link>
  );
}

export default function BlogAuthorSocials({author}) {
  const entries = Object.entries(author.socials ?? {});
  return (
    <div className={styles.authorSocials}>
      {entries.map(([platform, linkUrl]) => {
        return <SocialLink key={platform} platform={platform} link={linkUrl} />;
      })}
    </div>
  );
}
