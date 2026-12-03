import React from 'react';
import Giscus from '@giscus/react';
import { useColorMode } from '@docusaurus/theme-common';
import useDocusaurusContext from '@docusaurus/useDocusaurusContext';
import { useLocation } from '@docusaurus/router';

const GiscusComment = () => {
  const { colorMode } = useColorMode();
  const {
    i18n: { currentLocale },
  } = useDocusaurusContext();
  const { pathname } = useLocation();

  const normalizedPath = pathname.replace(/^\/+|\/+$/g, '');
  if (
    !normalizedPath ||
    normalizedPath === 'en' ||
    pathname.includes('/tags/') ||
    pathname.includes('/page/')
  ) {
    return null;
  }

  const lang = currentLocale.startsWith('en') ? 'en' : 'zh-CN';

  return (
    <div className="giscus-wrapper">
      <Giscus
        id="comments"
        repo="skychx/blogs"
        repoId="MDEwOlJlcG9zaXRvcnkyODc2ODI4NzM="
        category="Announcements"
        categoryId="DIC_kwDOESWxOc4DMjMK"
        mapping="specific"
        term={normalizedPath}
        strict="1"
        reactionsEnabled="1"
        emitMetadata="0"
        inputPosition="top"
        theme={colorMode === 'dark' ? 'dark' : 'light'}
        lang={lang}
        loading="lazy"
      />
    </div>
  );
};

export default GiscusComment;
