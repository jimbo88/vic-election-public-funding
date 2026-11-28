import sys
import unittest
from pathlib import Path
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / 'server'))
import update

class PageTests(unittest.TestCase):
    def page(self, title='Bass District results', votes='40', formal='100'):
        return f'''<h1>{title}</h1><div class="statistics-container"><li><p>Formal votes:</p><p>{formal}</p></li></div><h2>First preference results</h2><table><tr><th>Candidate</th><th>Party</th><th>1st pref. votes</th><th>% votes</th></tr><tr><td>Example</td><td>Party</td><td>{votes}</td><td>40%</td></tr></table>'''
    def parse(self, html): return update.parse_page(html, 'assembly', 'Bass District', 'https://www.vec.vic.gov.au/')
    def test_first_preferences_and_denominator(self):
        result=self.parse(self.page()); self.assertEqual(result['rows'][0]['votes'],40); self.assertEqual(result['rows'][0]['percent'],40)
    def test_rejects_wrong_electorate(self):
        with self.assertRaises(ValueError): self.parse(self.page(title='Other District results'))
    def test_rejects_inconsistent_totals(self):
        with self.assertRaises(ValueError): self.parse(self.page(votes='101'))
    def test_north_eastern_metropolitan_title_exception_is_scoped(self):
        html='''<h1>North-Eastern Victoria Region results</h1><div class="statistics-container"><li><p>Formal votes:</p><p>100</p></li></div><h2>First preference results</h2><table><tr><th>Group Name</th><th>Total votes counted</th></tr><tr><td>Group</td><td>25</td></tr></table>'''
        result=update.parse_page(html,'council','North-Eastern Metropolitan Region','https://www.vec.vic.gov.au/')
        self.assertEqual(result['rows'][0]['votes'],25)
        with self.assertRaises(ValueError): update.parse_page(html,'council','Eastern Victoria Region','https://www.vec.vic.gov.au/')
    def test_council_uses_total_not_above_line(self):
        html='''<h1>Eastern Victoria Region results</h1><div class="statistics-container"><li><p>Formal votes:</p><p>100</p></li></div><h2>First preference results</h2><table><tr><th></th><th>Group Name</th><th>Above the line</th><th>Below the line</th><th>Total votes counted</th></tr><tr><td>A</td><td>Group</td><td>20</td><td>5</td><td>25</td></tr></table>'''
        result=update.parse_page(html,'council','Eastern Victoria Region','https://www.vec.vic.gov.au/');self.assertEqual(result['rows'][0]['votes'],25)
if __name__ == '__main__': unittest.main()
