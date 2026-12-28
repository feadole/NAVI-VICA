import React from "react";
import Svg, {Path, Circle} from "react-native-svg";

// Front view of the folding rotor and camera on the NAVI-BI accessory.
export function DroneMark({color,size=24}:{color:string;size?:number}){
  return <Svg width={size} height={size} viewBox="0 0 32 32" fill="none" stroke={color}
    strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" accessible={false}>
    <Path d="M3 6h26M16 4v7M9 12q7-2 14 0c3 1 4 3 3 6l-1 3q-1 3-5 3h-8q-4 0-5-3l-1-3q-1-5 3-6ZM9 24l-2 3m16-3 2 3"/>
    <Circle cx={16} cy={17.5} r={3}/>
  </Svg>;
}
