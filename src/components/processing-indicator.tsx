import {UiIcon} from "./ui-icon";
export function ProcessingIndicator({children,compact=false}:{children:React.ReactNode;compact?:boolean}){
  return <span className={"processing-indicator"+(compact?" is-compact":"")} role="status"><span className="processing-hourglass"><UiIcon name="hourglass" size={compact?16:20}/></span><span>{children}</span></span>;
}
