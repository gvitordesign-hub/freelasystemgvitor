import assert from 'node:assert';
import { it } from 'vitest';
import { estimativaIrpf, linhasDaNota, projecaoAno, reconhecerReceita, situacaoDas, situacaoTeto, somaDoAno, tetoDoAno, vencimentoDas } from '@/lib/mei/motor';

const eq: (a: unknown, b: unknown) => void = assert.deepStrictEqual;
const p={ano:2027,tetoAnual:110000,tetoMensalAbertura:9166.67,toleranciaPct:20};
it('teto',()=>{
  eq(tetoDoAno(p,'2027-03-15'),91666.70);
  eq(tetoDoAno(p,'2027-01-10'),110000);
  eq(tetoDoAno(p,'2020-05-01'),110000);
  eq(tetoDoAno(p,null),110000);
  eq(tetoDoAno(p,'2028-01-01'),0)});
it('situacao',()=>eq([80000,110000,110000.01,132000,132000.01].map(v=>situacaoTeto(v,110000,20)),['ok','atencao','excedeu_ate_tolerancia','excedeu_ate_tolerancia','excedeu_acima']));
const L=(data: string,v: number,concluida=true)=>({data,centavos:v*100,concluida});
  const N=(emissao: string,v: number)=>({emissao,centavos:v*100});
it('dez/jan',()=>{
  const r=reconhecerReceita([L('2027-12-10',100)],[N('2028-01-05',100)]);
  eq(somaDoAno(r,2027),100);
  eq(somaDoAno(r,2028),0)});
it('antecipada',()=>{
  const r=reconhecerReceita([L('2028-01-10',100,false)],[N('2027-12-05',100)]);
  eq(somaDoAno(r,2027),100);
  eq(somaDoAno(r,2028),0)});
it('antecipada depois concluida',()=>eq(somaDoAno(reconhecerReceita([L('2028-01-10',100)],[N('2027-12-05',100)]),2027),100));
it('pendente',()=>eq(reconhecerReceita([L('2027-02-01',100,false)],[]),[]));
it('entregue nao pago/parcial',()=>{
  const r=reconhecerReceita([L('2027-02-01',100),L('2027-02-03',50)],[N('2027-02-20',120)]);
  eq(somaDoAno(r,2027),150);
  eq(r.filter(x=>!x.documentado).map(x=>x.centavos),[3000])});
it('centavos',()=>{
  const d=['2027-01-01','2027-01-02','2027-01-03'].map(data=>({data,valor:80,concluida:true}));
  eq(linhasDaNota(d,100,'2027-01-01').map(x=>x.centavos),[3333,3333,3334]);
  eq(linhasDaNota(d,null,'').map(x=>x.centavos),[8000,8000,8000]);
  eq(linhasDaNota([],0,'2027-01-01'),[]);
  eq(linhasDaNota([],50,'2027-01-01'),[{data:'2027-01-01',centavos:5000,concluida:true}])});
it('irpf',()=>{
  eq(estimativaIrpf(60000,20000,32),{lucro:40000,isento:19200,tributavel:20800});
  eq(estimativaIrpf(100,200,32),{lucro:0,isento:0,tributavel:0})});
it('das',()=>{
  eq(vencimentoDas('2027-01'),'2027-02-22');
  eq(vencimentoDas('2026-12'),'2027-01-20');
  eq(vencimentoDas('2027-12'),'2028-01-20');
  eq(vencimentoDas('2026-12',new Set(['2027-01-20'])),'2027-01-21');
  eq(situacaoDas('2027-01-20',null,'2027-01-20'),'PENDENTE');
  eq(situacaoDas('2027-01-20',null,'2027-01-21'),'ATRASADO')});

it('projecao',()=>{
  eq(projecaoAno(1000,2027,'2027-01-15',null),null);
  eq(projecaoAno(3650,2027,'2027-12-31',null),3650)});
