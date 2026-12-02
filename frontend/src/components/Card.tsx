import {type ReactNode} from 'react';

import styles from './Card.module.css';

type CardProps = {
    children: ReactNode;
    className?: string;
    variant?: 'default' | 'empty';
    /** `feed` lays out a media column beside the body; block stacks children. */
    layout?: 'block' | 'feed';
    id?: string;
};

export function Card({children, className, variant = 'default', layout = 'block', id}: CardProps) {
    const classes = [
        styles.card,
        layout === 'feed' && styles.feedCard,
        variant === 'empty' && styles.empty,
        className,
    ]
        .filter(Boolean)
        .join(' ');

    return <article id={id} className={classes}>{children}</article>;
}

