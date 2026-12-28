import {useRef} from "react";
import {Bell, Bookmark, CircleHelp, Eye, Search, X} from "lucide-react";

const steps = [
 [Search,"Search and book","Choose airports and dates. For a round trip, select a return to see the total. Google Flights opens in a new tab to finish booking."],
 [Bookmark,"Compare flights","Bookmark two or more flights to compare them in this search. Explore checks other dates and airports. Trends shows past fares for the route."],
 [Eye,"Watch a search","Sign in and choose Watch search to track the lowest fare matching your filters. Checks run every six hours while the server is running."],
 [Bell,"Choose your emails","In Watching, open Notifications for price drops, target alerts or scheduled updates. A target highlights deals without filtering out higher prices."],
];
export default function SearchHelp({guest,first,canReset}){
 const dialog=useRef(null);
 return <>
 <div className="searchHeading">
 <h1>Find a flight</h1>
 <div>{canReset&&<a href="/">Reset</a>}<button type="button" onClick={()=>dialog.current.showModal()} aria-haspopup="dialog"><CircleHelp size={16}/>How it works</button></div>
 </div>
 {first&&<p className="firstSearch">{guest?"Search as a guest. Sign in to track prices and get email alerts.":"Choose Watch search in your results to start tracking prices."}</p>}
 <dialog className="guide" ref={dialog} aria-labelledby="guideTitle">
 <div className="dialogTitle"><h2 id="guideTitle">How Flight Tracker works</h2><button aria-label="Close help" onClick={()=>dialog.current.close()}><X size={18}/></button></div>
 {steps.map(([Icon,title,copy])=><section key={title}><Icon size={18}/><div><b>{title}</b><p>{copy}</p></div></section>)}
 {guest&&<small>Accounts are invitation only. Open your invitation email to join.</small>}
 </dialog>
 </>
}
