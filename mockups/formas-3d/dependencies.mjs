import * as THREE from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {parseExpressionAt} from 'acorn'
import * as kernel from './vendor/tikz-core.js'
import {prepareTikzSource} from '../../src/lib/tikz/source.ts'
import {compilarTikzPreparadoSincrono} from '../../src/lib/tikz/proprio/compilador.ts'
import {precisaDeTex} from '../../src/lib/tikz/proprio/cobertura.ts'
window.lib3={THREE,GLTFLoader,RoundedBoxGeometry,parseExpressionAt,compile(source){
 const code=prepareTikzSource(source)
 const unsupported=precisaDeTex(code)
 if(unsupported)throw Error(unsupported.mensagem)
 const result=compilarTikzPreparadoSincrono(code,kernel)
 if(!result.figura.elementos.length)throw Error('Nenhum elemento reconhecido.')
 return result
}}
