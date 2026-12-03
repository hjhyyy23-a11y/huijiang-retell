# -*- coding: utf-8 -*-
"""把《问对》题库（question-bank.js）转成诊断站所需的三份裸数组 JSON。

数据来源：
  1. 问对题库：<QB>
     - QUESTIONS：1502 题，字段 id/tid/topic/grade/diff/type/stem/ans/exp/ch
     - TOPICS：354 个知识点，字段 id/name/ch/grade/count
  2. 参考题库：<REF>
     - topics.json / dependencies.json / questions.json
     问对题库由该库的数学子集生成，同 id 题干与答案完全一致；
     用它补齐 choice 选项、先修关系、知识点描述/课标等字段。

输出：<OUT>/data/{topics,dependencies,questions}.json
另外输出 <OUT>/data/verification-report.json（构建期校验报告）。
"""
import json
import math
import os
import re
import sys
from fractions import Fraction

QB = r'd:/老大的文件/英语学习2026/temp_20261115_03/问对-小程序/data/question-bank.js'
REF = r'D:/老大的文件/英语学习2026/temp_20261024_01/cn-math-taxonomy/data'
OUT = r'd:/老大的文件/英语学习2026/temp_20261115_03/问对-诊断站'

if len(sys.argv) > 3:
    QB, REF, OUT = sys.argv[1], sys.argv[2], sys.argv[3]

VOL_ORDER = ['九上', '九下', '高一', '高二', '选必一', '选必二', '选必三']
CN_NUM = {'一': 1, '二': 2, '三': 3, '四': 4, '五': 5, '六': 6, '七': 7, '八': 8, '九': 9, '十': 10,
          '十一': 11, '十二': 12, '十三': 13, '十四': 14, '十五': 15, '十六': 16, '十七': 17,
          '十八': 18, '十九': 19, '二十': 20, '二十一': 21, '二十二': 22, '二十三': 23, '二十四': 24,
          '二十五': 25, '二十六': 26, '二十七': 27, '二十八': 28, '二十九': 29, '三十': 30,
          '三十一': 31, '三十二': 32, '三十三': 33, '三十四': 34, '三十五': 35, '三十六': 36,
          '三十七': 37, '三十八': 38, '三十九': 39, '四十': 40}
SECTION_LABELS = ('综合与实践', '拓展', '综合应用', '数学建模', '数学探究')


def load_bank(path):
    text = open(path, encoding='utf-8').read()
    def pick(name):
        m = re.search(r'const %s = (\[.*?\]);' % name, text, re.S)
        if not m:
            raise SystemExit('无法从题库中提取 %s' % name)
        return json.loads(m.group(1))
    return pick('QUESTIONS'), pick('TOPICS')


def sec_num(text):
    """从「第二十八章」取 28；无法解析返回 99。"""
    m = re.search(r'第([一二三四五六七八九十]+)章', text)
    return CN_NUM.get(m.group(1), 99) if m else 99


def split_chapter(ch):
    """把「九上 第二十八章 旋转 28.1」拆成 (册, 章, 节)。"""
    parts = str(ch).split()
    if len(parts) < 2:
        return parts[0] if parts else '', '', ''
    vol = parts[0]
    rest = parts[1:]
    section = ''
    if len(rest) >= 2:
        last = rest[-1]
        if re.fullmatch(r'\d+(\.\d+)+', last) or last in SECTION_LABELS or last.startswith('综合应用'):
            section = last
            rest = rest[:-1]
    return vol, ' '.join(rest), section


def eval_answer_part(text, extra=None):
    """把答案片段转成数值；失败返回 None。"""
    s = str(text).strip().replace('（', '(').replace('）', ')')
    s = s.replace('，', ',').replace('×', '*').replace('÷', '/').replace(' ', '')
    if not s:
        return None
    if re.fullmatch(r'-?\d+/\d+', s):
        try:
            a, b = s.split('/')
            return Fraction(int(a), int(b))
        except ZeroDivisionError:
            return None
    try:
        g = {'__builtins__': {}, 'Fraction': Fraction, 'isqrt': math.isqrt,
             'abs': abs, 'max': max, 'min': min, 'range': range, 'sqrt': math.sqrt}
        if extra:
            g.update(extra)
        return eval(s, g)  # noqa: S307 构建期脚本，输入为本地可信数据
    except Exception:
        return None


def norm_verify(value):
    """把 verify 求值结果编码成可被 JS 安全求值的字面量。"""
    if isinstance(value, Fraction):
        return '%d/%d' % (value.numerator, value.denominator)
    if isinstance(value, (list, tuple)):
        return '[' + ', '.join(norm_verify(v) for v in value) + ']'
    if isinstance(value, bool):
        return '1' if value else '0'
    if isinstance(value, (int, float)):
        if isinstance(value, float) and value.is_integer():
            return str(int(value))
        return repr(value)
    return None


def flatten(value):
    if isinstance(value, (list, tuple)):
        out = []
        for v in value:
            out.extend(flatten(v))
        return out
    return [value]


def numbers_equal(a, b):
    try:
        fa, fb = float(a), float(b)
    except Exception:
        return False
    return abs(fa - fb) <= 1e-9


def main():
    questions, bank_topics = load_bank(QB)
    ref_topics = json.load(open(os.path.join(REF, 'topics.json'), encoding='utf-8'))
    ref_deps = json.load(open(os.path.join(REF, 'dependencies.json'), encoding='utf-8'))
    ref_questions = json.load(open(os.path.join(REF, 'questions.json'), encoding='utf-8'))

    ref_topic_map = {t['id']: t for t in ref_topics}
    ref_q_map = {q['id']: q for q in ref_questions}
    bank_topic_ids = [t['id'] for t in bank_topics]
    id_set = set(bank_topic_ids)

    report = {
        'source': {'questions': len(questions), 'topics': len(bank_topics)},
        'errors': [], 'warnings': [],
        'no_verify': [], 'verify_unsupported': [], 'verify_mismatch': [],
        'choice_no_choices': [],
    }

    # ---------- 题目 ----------
    by_topic = {}
    for q in questions:
        by_topic.setdefault(q['tid'], []).append(q)

    out_questions = []
    for tid in bank_topic_ids:
        group = by_topic.get(tid, [])
        for v in group:
            if v['id'] not in ref_q_map:
                report['errors'].append('题目在参考库缺失：%s' % v['id'])

        def qnum(q):
            m = re.search(r'_q(\d+)$', q['id'])
            return int(m.group(1)) if m else 0
        group.sort(key=qnum)
        for i, q in enumerate(group, 1):
            rq = ref_q_map.get(q['id'], {})
            item = {
                'id': '%s_q%d' % (tid, i),
                'topicId': tid,
                'difficulty': q['diff'],
                'type': q['type'],
                'prompt': q['stem'],
                'answer': str(q['ans']),
                'explanation': q.get('exp', ''),
            }
            if q['type'] == 'choice':
                choices = rq.get('choices') or []
                if len(choices) < 2:
                    report['choice_no_choices'].append(q['id'])
                    item['type'] = 'self'
                else:
                    texts = [c['text'].strip() for c in choices]
                    if len(set(texts)) != len(texts):
                        report['errors'].append('选项文字重复：%s' % q['id'])
                    if not any(c['key'] == item['answer'] for c in choices):
                        report['errors'].append('答案 key 不在选项中：%s' % q['id'])
                    item['choices'] = [{'key': c['key'], 'text': c['text']} for c in choices]
            # verify：选项题不适用（答案是比较字母），数值题尽量保留
            raw_verify = rq.get('verify')
            if raw_verify and item['type'] == 'numeric':
                try:
                    g = {'__builtins__': {}, 'Fraction': Fraction, 'isqrt': math.isqrt,
                         'abs': abs, 'max': max, 'min': min, 'range': range, 'sqrt': math.sqrt}
                    value = eval(raw_verify, g)  # noqa: S307
                    literal = norm_verify(value)
                    if literal is None:
                        report['verify_unsupported'].append(q['id'])
                    else:
                        ans_parts = [p for p in re.split(r'[，,、;；]', item['answer']) if p.strip()]
                        vals = flatten(value)
                        ok = len(vals) == len(ans_parts) and all(
                            numbers_equal(v, eval_answer_part(a)) for v, a in zip(vals, ans_parts))
                        if ok:
                            item['verify'] = literal
                        else:
                            report['verify_mismatch'].append({
                                'id': q['id'], 'answer': item['answer'], 'verify': literal})
                except Exception:
                    report['verify_unsupported'].append(q['id'])
            elif item['type'] == 'numeric':
                report['no_verify'].append(q['id'])
            out_questions.append(item)

    # ---------- 知识点 ----------
    def grade_of(raw):
        # 规格要求 1–12；参考库用 13/14 表示选必二/三，统一收敛到 12
        return min(12, max(1, int(raw)))

    topics_sorted = [ref_topic_map[tid] for tid in bank_topic_ids if tid in ref_topic_map]
    missing = [tid for tid in bank_topic_ids if tid not in ref_topic_map]
    for tid in missing:
        report['errors'].append('知识点在参考库缺失：%s' % tid)

    ordered = sorted(
        topics_sorted,
        key=lambda t: (grade_of(t.get('grade', 0)),
                       VOL_ORDER.index(t['chapter'].split()[0]) if t['chapter'].split()[0] in VOL_ORDER else 99,
                       sec_num(t['chapter'])))

    out_topics = []
    first_q = {}
    for q in out_questions:
        first_q.setdefault(q['topicId'], q)
    for t in ordered:
        vol, chap, section = split_chapter(t['chapter'])
        q1 = first_q.get(t['id'])
        diag = {'question': q1['prompt'] if q1 else '', 'answer': ''}
        if q1:
            if q1['type'] == 'choice':
                diag['answer'] = next((c['text'] for c in q1.get('choices', []) if c['key'] == q1['answer']),
                                      q1['answer'])
            else:
                diag['answer'] = q1['answer']
        criteria = t.get('mastery_criteria') or []
        if not (2 <= len(criteria) <= 4):
            report['warnings'].append('mastery_criteria 数量异常：%s' % t['id'])
        out_topics.append({
            'id': t['id'],
            'name': t['name'],
            'domain': t.get('domain', ''),
            'grade': grade_of(t.get('grade', 0)),
            'semester': t.get('semester', ''),
            'chapter': t['chapter'],
            'section': section,
            'type': t.get('type', 'conceptual'),
            'description': t.get('description', ''),
            'mastery_criteria': criteria,
            'diagnostic_question': diag,
            'external': bool(t.get('external', False)),
            'standards': t.get('standards') or [],
            'root_reason': t.get('root_reason', ''),
        })

    # ---------- 先修 ----------
    out_deps = []
    seen = set()
    for d in ref_deps:
        if d['topicId'] in id_set and d['prerequisiteId'] in id_set:
            key = (d['topicId'], d['prerequisiteId'])
            if key in seen:
                report['errors'].append('重复先修：%s -> %s' % key)
                continue
            seen.add(key)
            if d['strength'] not in ('hard', 'soft'):
                report['errors'].append('先修强度非法：%s' % d['strength'])
            out_deps.append({
                'topicId': d['topicId'],
                'prerequisiteId': d['prerequisiteId'],
                'strength': d['strength'],
                'reason': d.get('reason', ''),
            })

    # 环检测
    graph = {}
    for d in out_deps:
        graph.setdefault(d['topicId'], []).append(d['prerequisiteId'])
    state = {}
    def dfs(node, stack):
        state[node] = 1
        for pre in graph.get(node, []):
            if state.get(pre) == 1:
                report['errors'].append('先修成环：%s' % ' -> '.join(stack + [pre]))
            elif state.get(pre, 0) == 0:
                dfs(pre, stack + [node])
        state[node] = 2
    for t in out_topics:
        if state.get(t['id'], 0) == 0:
            dfs(t['id'], [])

    # 诊断题必须是第 1 题题干的前缀
    for t in out_topics:
        q1 = first_q.get(t['id'])
        if q1 and not q1['prompt'].startswith(t['diagnostic_question']['question']):
            report['errors'].append('诊断题不是第 1 题前缀：%s' % t['id'])

    os.makedirs(os.path.join(OUT, 'data'), exist_ok=True)
    def dump(name, obj):
        path = os.path.join(OUT, 'data', name)
        with open(path, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(obj, f, ensure_ascii=False, indent=1)
            f.write('\n')
        return path

    dump('topics.json', out_topics)
    dump('dependencies.json', out_deps)
    dump('questions.json', out_questions)
    dump('verification-report.json', report)

    print('知识点 %d，先修 %d，题目 %d' % (len(out_topics), len(out_deps), len(out_questions)))
    print('errors %d, warnings %d, 无 verify %d, 无法求值 %d, 答案不一致 %d, choice 缺选项 %d' % (
        len(report['errors']), len(report['warnings']), len(report['no_verify']),
        len(report['verify_unsupported']), len(report['verify_mismatch']),
        len(report['choice_no_choices'])))
    if report['errors']:
        print('前 10 条错误：')
        for e in report['errors'][:10]:
            print('  -', e)


if __name__ == '__main__':
    main()
