import React from 'react';
import Footer from '@theme-original/BlogPostItem/Footer';

import GiscusComment from '../../GiscusComment';

export default function FooterWrapper(props) {
  return (
    <>
      <Footer {...props} />
      <GiscusComment />
    </>
  );
}
