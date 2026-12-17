import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import CopyButton from '../components/CopyButton';
import { SPEC_SEARCH_URL } from '../components/Layout';
import { t } from '../i18n';
import { CHECKS } from '../lib/findings';

function Prompt({ title, text }: { title: string; text: string }) {
  return (
    <div className="prompt-box">
      <div className="prompt-bar">
        <span>{title}</span>
        <CopyButton text={text} />
      </div>
      <pre>{text}</pre>
    </div>
  );
}

function Case({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="case">
      <p className="case-title">{title}</p>
      {children}
    </div>
  );
}

const PROMPT_PDF_JA = `添付の取扱説明書（PDF）の仕様表と、添付の仕様表マスター（Excel の Specs シート）のうち同じ機種・同じ言語の行を比べてください。

機種：［機種名］
言語：［日本語版 / 英語版］
資料番号：［例：4800542JBQ］

1. 値が違う項目、マスターにない項目、PDF にない項目を表にしてください。
   列：項目 / PDF の値（ページ）/ マスターの値（ID）/ 違いの内容
2. 単位の換算（mm と inch など）や書き方だけの違いは、別の表に分けてください。
3. 推測はしないでください。PDF で読み取れない箇所は「読めない」と書いてください。`;

const PROMPT_PDF_EN = `Compare the spec tables in the attached manual (PDF) with the rows of the attached spec master (Excel, Specs sheet) for the same machine and language.

Machine: [machine]
Language: [English / Japanese manual]
Document no.: [e.g. 4800542EBU]

1. List, in a table, every item whose value differs, every item missing from the master and every item missing from the PDF.
   Columns: Item / PDF value (page) / Master value (ID) / What differs
2. Put differences that are only unit conversion (mm and inch) or wording in a separate table.
3. Do not guess. Where the PDF cannot be read, write "unreadable".`;

const PROMPT_NAME_JA = `以下は見積に使うユニットの日本語名と英語名です（相違点チェッカーからコピー）。日本語名と英語名の内容が合っていない、または同じユニットなのに英語名が統一されていません。

［ここにカードの「コピー」の内容を貼り付け］

1. 日本語名の内容に合う英語名を提案してください。数値・型式は日本語名を正とし、日本語名の方が誤りかもしれないものは「要確認」としてください。
2. 既存の英語名のうち一番近いものを土台にし、書き方（大文字・略語・単位）はそれに合わせてください。
3. 結果は表で：細目コード / 現在の英語名 / 提案 / 理由`;

const PROMPT_NAME_EN = `Below are the Japanese and English names of units used on quotations (copied from the Difference Checker). The English name does not match the Japanese one, or the same unit has several English names.

[Paste the card's "Copy" text here]

1. Suggest an English name that matches the Japanese name. Treat the values and model numbers in the Japanese name as correct; mark "check" where the Japanese name itself may be wrong.
2. Start from the closest existing English name and follow its style (capitals, abbreviations, units).
3. Answer in a table: Part no. / Current English name / Suggestion / Reason`;

export default function Info() {
  return (
    <div className="wrap page info">
      <div className="page-head">
        <h1>{t('Info center', '情報センター')}</h1>
        <p className="lead">
          {t(
            'What each check finds, and what to do in the usual cases. There is nothing to mark as done here: fix the source, upload it again, and the difference is gone.',
            '各チェックで見つかるものと、よくあるケースの対応方法です。このサイトで「対応済み」にする操作はありません。元のデータを直して再アップロードすれば、その相違点は消えます。',
          )}
        </p>
      </div>

      <section>
        <h2>{t('The checks', 'チェックの種類')}</h2>
        <ul>
          {CHECKS.map((c) => (
            <li key={c.id}>
              <strong>{t(c.en, c.ja)}</strong>：{t(c.enHelp, c.jaHelp)}
            </li>
          ))}
        </ul>
        <p className="small muted" style={{ marginTop: 12 }}>
          {t(
            'The unit-table checks only look at units on overseas quotations: 見積 非表示 and ONELINE非表示 are not 1, and the maintenance memo does not mark the code as unused. Units hidden from overseas quotations never needed an English name. Different wording of the same option on different machines ("bar cap. 51mm" / "for bar capacity 51mm") is not listed; only names that disagree on a number or model number are.',
            'ユニット表のチェックは海外向けの見積に出るユニットだけが対象です（見積 非表示・ONELINE非表示が1でなく、メンテナンス用メモで「使用していない」となっていないもの）。海外の見積に出ないユニットには英語名は不要なためです。また、同じオプションの英語の書き方が機種によって違うだけのもの（「bar cap. 51mm」と「for bar capacity 51mm」など）は載せず、数値や型式が食い違うものだけを載せています。',
          )}
        </p>
      </section>

      <section>
        <h2>{t('What to do', 'ケース別の対応')}</h2>

        <Case title={t('A new or revised manual came out', '新しい取説・改訂版が出た')}>
          <ol>
            <li>
              {t('Add it to the spec master as usual on ', 'いつも通り')}
              <a className="text-link" href={SPEC_SEARCH_URL} target="_blank" rel="noreferrer">
                {t('Spec Search', '仕様検索')}
              </a>
              {t(' (Update data).', 'の「データ更新」で仕様表マスターに反映します。')}
            </li>
            <li>{t('Download the new master from Spec Search.', '仕様検索から新しいマスターをダウンロードします。')}</li>
            <li>
              {t('Upload it here under Spec master on ', 'ここの')}
              <Link className="text-link" to="/update">
                {t('Update', 'データ更新')}
              </Link>
              {t('.', 'で「仕様表マスター」にアップロードします。')}
            </li>
          </ol>
        </Case>

        <Case title={t('I only want to check one PDF, quickly', 'PDFを1冊だけ急いで確認したい')}>
          <p>
            {t(
              'Open a new Claude chat, attach the PDF and the spec master Excel, and paste the prompt below. Claude lists the differences; fix the master on Spec Search as usual.',
              'Claude で新しいチャットを開き、PDF と仕様表マスターの Excel を添付して、下のプロンプトを貼り付けてください。違いが一覧になるので、いつも通り仕様検索でマスターを直してください。',
            )}
          </p>
          <Prompt title={t('Check one manual against the master', '取説1冊をマスターと照合')} text={t(PROMPT_PDF_EN, PROMPT_PDF_JA)} />
        </Case>

        <Case title={t('The unit table was re-exported from AS400', 'ユニット表をAS400から出し直した')}>
          <p>
            {t('Upload it under Unit table on ', '')}
            <Link className="text-link" to="/update">
              {t('Update', 'データ更新')}
            </Link>
            {t(
              '. The page shows which column each header was found in before you publish.',
              'で「ユニット表」にアップロードしてください。公開前に、各見出しが何列目にあったかが表示されます。',
            )}
          </p>
        </Case>

        <Case title={t('Columns in the unit table were moved or added', 'ユニット表の列を並べ替えた・追加した')}>
          <p>
            {t(
              'No problem. The quotation macro and this site both find columns by their header, not their position. Only a renamed or deleted header matters: the Update page then shows "Not found". Put the header back as it was. The macro needs 細目コード and 英語名.',
              '問題ありません。見積マクロもこのサイトも、列の位置ではなく見出し名で列を探します。困るのは見出し名を変えた・消した場合だけで、そのときはデータ更新ページに「見つかりません」と出ます。見出しを元の名前に戻してください。マクロに必要なのは「細目コード」と「英語名」です。',
            )}
          </p>
        </Case>

        <Case title={t('A unit name is wrong', 'ユニット名が間違っていた')}>
          <ol>
            <li>
              {t('Press Copy on the card. To get a suggested English name, paste it into Claude with this prompt:', 'カードの「コピー」を押します。英語名の案がほしいときは、下のプロンプトと一緒に Claude に貼り付けます。')}
              <Prompt title={t('Suggest an English name', '英語名の案を出す')} text={t(PROMPT_NAME_EN, PROMPT_NAME_JA)} />
            </li>
            <li>{t('Have the unit master in AS400 corrected.', 'AS400のユニットマスターを修正（担当者に依頼）します。')}</li>
            <li>{t('Re-export the unit table and upload it here.', 'ユニット表を出し直して、ここにアップロードします。')}</li>
          </ol>
        </Case>

        <Case title={t('The difference is on purpose', 'わざと違えている（間違いではない）')}>
          <p>
            {t(
              'It stays in the list. For a manual difference, write the reason in the conflict note (相違メモ) of the spec master; it is shown on the card here and on Spec Search.',
              '一覧には残ります。取説の相違なら、仕様表マスターの「相違メモ」に理由を書いておくと、ここのカードと仕様検索に表示されます。',
            )}
          </p>
        </Case>

        <Case title={t('The check looks wrong', 'チェックの誤検出だと思う')}>
          <p>
            {t(
              'The value and model-number checks read the names automatically and can misread unusual wording. Copy the card and send it to the site’s maintainer.',
              '数値・型式のチェックは名前を自動で読み取るので、珍しい書き方を読み違えることがあります。カードをコピーしてサイト管理者に送ってください。',
            )}
          </p>
        </Case>
      </section>

      <section>
        <h2>{t('Where the data comes from', 'データの出どころ')}</h2>
        <ul>
          <li>{t('Manuals: the spec master Excel (the same file Spec Search publishes). Rows marked "cf" are the differences.', '取説：仕様表マスターの Excel（仕様検索と同じファイル）。「cf」の行が相違点です。')}</li>
          <li>{t('Unit names: the "Unit name" sheet (AS400 export), rows on overseas quotations only (see above).', 'ユニット名：「Unit name」シート（AS400出力）。海外向けの見積に出る行だけ（上記）。')}</li>
          <li>{t('The Excel files are read in your browser and are not uploaded; only the differences are stored, behind the password.', 'Excel ファイルはブラウザ内で読み込むだけで送信されません。保存されるのは相違点だけで、パスワードで保護されています。')}</li>
        </ul>
      </section>
    </div>
  );
}
