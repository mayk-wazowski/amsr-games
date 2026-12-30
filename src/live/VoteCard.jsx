import { useEffect, useState } from 'react';
import { BlackheadIcon, GiantIcon, HairIcon } from './StageArt.jsx';
import { theVote } from './theBoss.js';
import './vote.css';

const SPOT_ICON = { bigCyst: GiantIcon, giantPimple: GiantIcon, noseCongestion: BlackheadIcon, noseHair: HairIcon, browHair: HairIcon, beardHair: HairIcon };

export const VotePicture = ({ o, kind }) => {
  if (o.pic) return <img src={o.pic} alt="" />;
  const Icon = kind === 'spot' && SPOT_ICON[o.id];
  return Icon ? <Icon /> : null;
};

/** The vote above the head: three choices with their number, and how many are for each. A gift's message takes the lower line. */
export default function VoteCard({ news }) {
  const [v, setV] = useState(() => theVote().shown);
  useEffect(() => {
    const id = setInterval(() => setV(theVote().shown), 300);
    return () => clearInterval(id);
  }, []);
  if (!v) return null;
  return (
    <div className="vote-card" role="status">
      <p className="vote-title">{v.title}</p>
      <ol>
        {v.options.map((o) => (
          <li key={o.id} className={o.ahead ? 'ahead' : ''}>
            <span className="vote-pic"><VotePicture o={o} kind={v.kind} /><b>{o.n}</b></span>
            <span className="vote-name">{o.label}</span>
            <span className="vote-bar"><i style={{ transform: `scaleX(${o.part / 100})` }} /></span>
            <span className="vote-count">{o.votes.toLocaleString('en-US')}</span>
          </li>
        ))}
      </ol>
      {news ? <p className="boss-line hit" key={news.id}><b dir="auto">{news.name}</b> {news.said}</p> : <p className="boss-line">{v.last ? <b>Last votes!</b> : <>Type <b className="word giant">1</b> <b className="word giant">2</b> or <b className="word giant">3</b> in the chat</>}</p>}
    </div>
  );
}
