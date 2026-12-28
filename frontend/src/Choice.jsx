import {ChevronDown} from "lucide-react";
export default function Choice({icon:Icon,label,children}){
return <details className="searchChoice" name="flight-options" onKeyDown={e=>{
 if(e.key==="Escape"){e.currentTarget.open=false;e.currentTarget.querySelector("summary").focus()}
}}>
<summary><Icon size={16}/><span>{label}</span><ChevronDown size={15}/></summary>
<div className="choiceBody">{children}</div>
</details>
}

