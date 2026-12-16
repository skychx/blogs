import React, { memo } from "react";
import Translate from "@docusaurus/Translate";

import styles from './book.module.css';

export const Book = memo((props) => {
  // console.log('props', props)
  const referrer = props.referrer ? 'origin' : 'no-referrer';
  return (
    <div className={styles.item}>
      <div className={styles.bookWrap}>
        <div className={styles['book-container']}>
        <div className={styles.book}>
          <img onClick={(e)=>{e.stopPropagation()}} src={props.img} referrerPolicy={referrer} alt={props.name} style={{ objectFit: 'cover'}} />
        </div>
      </div>
      </div>
      <div>
        <h3 className={styles.title}><a href={props.link}>{props.name}</a></h3>
        <div><b><Translate id="components.book.rating">个人评分：</Translate></b>{props.rate}</div>
        <div className={styles.center}>
          <b><Translate id="components.book.ebook">电子书：</Translate></b>
          <Label link={props.douban} type={'douban'} />
          <Label link={props.dedao} type={'dedao'} />
          <Label link={props.weixin} type={'weixin'} />
          <Label link={props.ituring} type={'ituring'} />
        </div>
        <b><Translate id="components.book.review">简评：</Translate></b>
        <div>{props.children}</div>
      </div>
    </div>
  )
});

const Label = (props) => {
  if (!props.link) {
    return null;
  }

  return (
    <a href={props.link} target="_blank" className={styles.center}>
      <span style={icon(props.type)} className={styles.icon} />
    </a>
  )
};

const icon = (img) => ({
  backgroundImage: `url(/img/ebook/${img}.png)`,
})

